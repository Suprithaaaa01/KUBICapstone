import type { Metadata } from "next";
import { Demo } from "./flow";

export const metadata: Metadata = {
  title: "Demo | Community farm loans",
};

export default function Page() {
  return <Demo />;
}
