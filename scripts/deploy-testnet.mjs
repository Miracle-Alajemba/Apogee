#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  Contract,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const WASM_DIR = path.join(ROOT_DIR, "target", "wasm32v1-none", "release");

const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE = process.env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET;
const SOURCE_ALIAS = process.env.STELLAR_SOURCE_ACCOUNT || "owner";

const server = new rpc.Server(RPC_URL);

function getSecretFromStellarCli(alias) {
  return execFileSync("stellar", ["keys", "show", alias], { encoding: "utf8" }).trim();
}

function getAddressFromStellarCli(alias, fallback) {
  try {
    return execFileSync("stellar", ["keys", "address", alias], { encoding: "utf8" }).trim();
  } catch {
    return fallback;
  }
}

async function submitAndWait(tx, signer) {
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(signer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") {
    throw new Error(`sendTransaction failed: ${JSON.stringify(sent.errorResult?.toXDR("base64") || sent)}`);
  }

  for (let i = 0; i < 40; i++) {
    const res = await server.getTransaction(sent.hash);
    if (res.status === "SUCCESS") {
      return { hash: sent.hash, response: res };
    }
    if (res.status === "FAILED") {
      throw new Error(`Transaction ${sent.hash} FAILED: ${JSON.stringify(res.resultXdr?.toXDR("base64"))}`);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for transaction ${sent.hash}`);
}

async function uploadWasm(signer, wasmFilename) {
  const wasmBytes = fs.readFileSync(path.join(WASM_DIR, wasmFilename));
  const account = await server.getAccount(signer.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(Operation.uploadContractWasm({ wasm: wasmBytes }))
    .setTimeout(60)
    .build();

  const { hash } = await submitAndWait(tx, signer);
  const wasmHashBuf = crypto.createHash("sha256").update(wasmBytes).digest();
  return { wasmHashBuf, wasmHashHex: wasmHashBuf.toString("hex"), txHash: hash };
}

async function deployContract(signer, wasmHashBuf, constructorArgs = []) {
  const salt = crypto.randomBytes(32);
  const account = await server.getAccount(signer.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.createCustomContract({
        address: Address.fromString(signer.publicKey()),
        wasmHash: wasmHashBuf,
        salt,
        constructorArgs,
      }),
    )
    .setTimeout(60)
    .build();

  const { hash, response } = await submitAndWait(tx, signer);
  const contractId = scValToNative(response.returnValue);
  return { contractId, txHash: hash };
}

async function invokeContract(signer, contractId, method, args = []) {
  const account = await server.getAccount(signer.publicKey());
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  return submitAndWait(tx, signer);
}

function buildExternalSignerScVal(verifierContractId, rawPubkey32) {
  // Soroban enum Signer::External(Address, Bytes) -> ScVal::scvVec([scvSymbol("External"), scvAddress, scvBytes])
  return xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("External"),
    Address.fromString(verifierContractId).toScVal(),
    xdr.ScVal.scvBytes(rawPubkey32),
  ]);
}

async function main() {
  const secret = process.env.APOGEE_OWNER_SECRET || getSecretFromStellarCli(SOURCE_ALIAS);
  const ownerKp = Keypair.fromSecret(secret);
  const ownerAddress = ownerKp.publicKey();
  const ownerPubkey32 = StrKey.decodeEd25519PublicKey(ownerAddress);

  console.log(`==> Deploying Apogee contracts to Stellar Testnet`);
  console.log(`    Deployer (${SOURCE_ALIAS}): ${ownerAddress}`);
  console.log(`    RPC: ${RPC_URL}\n`);

  console.log("==> 1/5 Deploying ed25519_verifier...");
  const verifierUpload = await uploadWasm(ownerKp, "ed25519_verifier.wasm");
  const verifierDeploy = await deployContract(ownerKp, verifierUpload.wasmHashBuf);
  console.log(`    Contract ID : ${verifierDeploy.contractId}`);
  console.log(`    Deploy Tx   : ${verifierDeploy.txHash}`);

  console.log("==> 2/5 Deploying apogee_policy...");
  const policyUpload = await uploadWasm(ownerKp, "apogee_policy.wasm");
  const policyDeploy = await deployContract(ownerKp, policyUpload.wasmHashBuf);
  console.log(`    Contract ID : ${policyDeploy.contractId}`);
  console.log(`    Deploy Tx   : ${policyDeploy.txHash}`);

  console.log("==> 3/5 Deploying demo_usdc...");
  const usdcUpload = await uploadWasm(ownerKp, "demo_usdc.wasm");
  const usdcDeploy = await deployContract(ownerKp, usdcUpload.wasmHashBuf);
  console.log(`    Contract ID : ${usdcDeploy.contractId}`);
  console.log(`    Deploy Tx   : ${usdcDeploy.txHash}`);

  console.log("==> 4/5 Uploading apogee_account WASM...");
  const accountUpload = await uploadWasm(ownerKp, "apogee_account.wasm");
  console.log(`    WASM Hash   : ${accountUpload.wasmHashHex}`);
  console.log(`    Upload Tx   : ${accountUpload.txHash}`);

  console.log("==> 5/5 Deploying default ApogeeAccount vault for owner...");
  const ownerSignerScVal = buildExternalSignerScVal(verifierDeploy.contractId, ownerPubkey32);
  const signersVec = xdr.ScVal.scvVec([ownerSignerScVal]);
  const emptyPoliciesMap = xdr.ScVal.scvMap([]);
  const vaultDeploy = await deployContract(ownerKp, accountUpload.wasmHashBuf, [
    signersVec,
    emptyPoliciesMap,
  ]);
  console.log(`    Vault ID    : ${vaultDeploy.contractId}`);
  console.log(`    Deploy Tx   : ${vaultDeploy.txHash}`);

  console.log("==> Funding default vault with 25.00 aUSDC via DemoUsdc faucet...");
  const faucetRes = await invokeContract(ownerKp, usdcDeploy.contractId, "faucet", [
    Address.fromString(vaultDeploy.contractId).toScVal(),
    nativeToScVal(25_0000000n, { type: "i128" }),
  ]);
  console.log(`    Faucet Tx   : ${faucetRes.hash}`);

  // Preserve existing OZ_CHANNELS_API_KEY if .env already exists
  const envPath = path.join(ROOT_DIR, ".env");
  let existingOzKey = "";
  if (fs.existsSync(envPath)) {
    const existing = fs.readFileSync(envPath, "utf8");
    const match = existing.match(/^OZ_CHANNELS_API_KEY=(.*)$/m);
    if (match) existingOzKey = match[1].trim();
  }

  const merchantApproved = getAddressFromStellarCli(
    "merchant-approved",
    "GDTOVNCG6CBLWLGZNOD6EIU3OHLM6NI76LCVNJ3VOPYCO5S25BJBP4ZD",
  );
  const merchantBlocked = getAddressFromStellarCli(
    "merchant-blocked",
    "GBJ65D5EWZNDNYEDZDB6PZVGD4RZY4TKW27WOVYOT2KOAGGNC7WBXYQ2",
  );

  const envContent = `# Stellar Testnet Configuration
STELLAR_NETWORK=testnet
STELLAR_RPC_URL=${RPC_URL}
STELLAR_NETWORK_PASSPHRASE="${NETWORK_PASSPHRASE}"

# Pre-funded Testnet Public Addresses
APOGEE_OWNER_ADDRESS=${ownerAddress}
APOGEE_MERCHANT_APPROVED_ADDRESS=${merchantApproved}
APOGEE_MERCHANT_BLOCKED_ADDRESS=${merchantBlocked}

# OpenZeppelin Channels Testnet Relayer (add your key here - never commit .env)
OZ_CHANNELS_API_KEY=${existingOzKey}
OZ_CHANNELS_BASE_URL=https://channels.openzeppelin.com/testnet

# Deployed Testnet Contract IDs
APOGEE_POLICY_CONTRACT_ID=${policyDeploy.contractId}
APOGEE_ACCOUNT_WASM_HASH=${accountUpload.wasmHashHex}
APOGEE_ED25519_VERIFIER_CONTRACT_ID=${verifierDeploy.contractId}
APOGEE_DEMO_USDC_CONTRACT_ID=${usdcDeploy.contractId}
APOGEE_DEFAULT_VAULT_CONTRACT_ID=${vaultDeploy.contractId}

# Local Demo Server & Mission Control Ports
DEMO_SERVER_PORT=4020
MISSION_CONTROL_PORT=5173
`;

  fs.writeFileSync(envPath, envContent, "utf8");

  console.log(`\n✅ Testnet deployment complete! Updated ${envPath}`);
}

main().catch((err) => {
  console.error("❌ Deployment failed:", err);
  process.exit(1);
});
