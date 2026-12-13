import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";
// registers GSAP plugins before any component runs
import "@/lib/gsap";
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
