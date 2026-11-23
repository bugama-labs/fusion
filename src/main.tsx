import { createRoot } from "react-dom/client";
import "@xterm/xterm/css/xterm.css";
import "./index.css";
import { App } from "./App";

// `npm run dev:mock`: the UI in a plain browser on a made-up backend (src/mock), for the
// "How it works" video. A release build has no VITE_FUSION_MOCK, and leaves the mock out.
if (import.meta.env.VITE_FUSION_MOCK === "1") {
  const { installMock } = await import("./mock");
  installMock();
}

// No StrictMode: its second mount in dev would start every tab's shell twice.
createRoot(document.getElementById("root")!).render(<App />);
