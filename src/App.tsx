import { Nav } from "./web/components/Nav";
import { Landing } from "./web/pages/Landing";
import { Library } from "./web/pages/Library";
import { Tool } from "./web/pages/Tool";
import { usePath } from "./web/router";

export function App() {
  const path = usePath();
  const page = path.startsWith("/alat") ? <Tool /> : path.startsWith("/library") ? <Library /> : <Landing />;
  return (
    <div className="grid-lines min-h-screen">
      <Nav />
      {page}
    </div>
  );
}
