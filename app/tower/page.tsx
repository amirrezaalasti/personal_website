import type { Metadata } from "next";
import TowerExperience from "@/components/tower/TowerExperience";

export const metadata: Metadata = {
  title: "The CV Tower | Amirreza Alasti",
  description:
    "Ride the elevator through Amirreza Alasti's career: an interactive 3D tower where every floor is a chapter of the CV.",
};

export default function TowerPage() {
  return <TowerExperience />;
}
