import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

// ?gallery shows every plant in 3D side by side (for checking how they look)
const Gallery = lazy(() => import("./components/PlantGallery"));
const gallery = new URLSearchParams(location.search).has("gallery");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {gallery ? <Suspense fallback={null}><Gallery /></Suspense> : <App />}
  </StrictMode>,
);
