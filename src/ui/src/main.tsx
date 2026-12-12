import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { DeckProvider } from "./DeckContext";
import "./styles.css";
import "./themefx.css";
import "./splash.css";
import "./nowplaying.css";
import "./features.css";

// StrictMode only acts in the dev build (and the component tests): effects run twice there so a missing clean-up
// shows up. The production build the host loads is unaffected.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DeckProvider>
      <App />
    </DeckProvider>
  </StrictMode>,
);
