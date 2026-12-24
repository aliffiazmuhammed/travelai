import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "@fontsource-variable/recursive/standard.css";
import App from "./App.tsx";
import "./index.css";
import "./styles/partners.css";

createRoot(document.getElementById("root")!).render(<App />);
