import "../api-base.js";   // first: served by GRISM Manager, the switch is reached through the manager (/n/<id>/...)
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import "../GrismStudio.css";
import "../manager/manager.css";
import "./grisma.css";
import GrismA from "./GrismA.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <GrismA />
  </StrictMode>,
);
