import { createRoot } from "react-dom/client";
import App from "./App";
import { DeckProvider } from "./DeckContext";
import "./styles.css";
import "./themefx.css";
import "./splash.css";
import "./nowplaying.css";
import "./features.css";

createRoot(document.getElementById("root")!).render(
  <DeckProvider>
    <App />
  </DeckProvider>,
);
