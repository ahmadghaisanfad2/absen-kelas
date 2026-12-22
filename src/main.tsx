import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary, ProblemScreen } from "./components/error-boundary";
import { getDriver } from "./lib/native";
import { DataSaver, errorMessage, LEGACY_STORAGE_KEY, loadAppData, setAsideDamage, type LoadResult } from "./lib/storage";
import type { AppData } from "./lib/types";
import "./styles.css";
import { WelcomeView } from "./views/welcome";

const driver = getDriver();
const root = createRoot(document.getElementById("root")!);

function Start({ loaded }: { loaded: LoadResult }) {
  const [session, setSession] = useState<{ data: AppData; saver: DataSaver; message?: string } | null>(() => {
    if (loaded.kind === "ready") {
      return { data: loaded.data, saver: new DataSaver(driver, loaded.saved, loaded.files) };
    }
    return null;
  });

  if (session) {
    return <App initialData={session.data} initialMessage={session.message} driver={driver} saver={session.saver} />;
  }
  return (
    <WelcomeView
      driver={driver}
      damage={loaded.kind === "damaged" ? loaded : null}
      onStart={async (data, message) => {
        const files = loaded.kind === "damaged" ? await setAsideDamage(driver, loaded, data) : loaded.files;
        const unchanged = loaded.kind === "damaged" && loaded.data === data;
        setSession({ data, message, saver: new DataSaver(driver, unchanged ? data : null, files) });
      }}
    />
  );
}

async function start() {
  try {
    const loaded = await loadAppData(driver, localStorage.getItem(LEGACY_STORAGE_KEY));
    root.render(
      <StrictMode>
        <ErrorBoundary>
          <Start loaded={loaded} />
        </ErrorBoundary>
      </StrictMode>
    );
  } catch (error) {
    root.render(
      <ProblemScreen
        title="Data belum bisa dibuka"
        description="Tidak ada data yang diubah. Biasanya ini karena folder data sedang dipakai program lain atau izinnya berubah."
        detail={errorMessage(error)}
      />
    );
  }
}

void start();
