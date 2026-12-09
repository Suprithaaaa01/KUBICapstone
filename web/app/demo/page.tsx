import type { Metadata } from "next";
import { Demo } from "./flow";

export const metadata: Metadata = {
  title: "Demo | Root Capital",
};

export default function Page() {
  return <Demo />;
}
