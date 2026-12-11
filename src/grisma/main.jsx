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
