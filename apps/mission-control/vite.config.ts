import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const DEMO_SERVER_PORT = process.env.DEMO_SERVER_PORT || "4020";
const MISSION_CONTROL_PORT = Number(process.env.MISSION_CONTROL_PORT || "5173");

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: MISSION_CONTROL_PORT,
    proxy: {
      "/api": `http://127.0.0.1:${DEMO_SERVER_PORT}`,
      "/x402": `http://127.0.0.1:${DEMO_SERVER_PORT}`,
      "/mpp": `http://127.0.0.1:${DEMO_SERVER_PORT}`,
    },
  },
});
