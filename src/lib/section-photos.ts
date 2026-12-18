import acquisition1 from "@/assets/section-acquisition.jpg.asset.json";
import acquisition2 from "@/assets/section-acquisition-2.jpg.asset.json";
import acquisition3 from "@/assets/section-acquisition-3.jpg.asset.json";
import priority1 from "@/assets/section-priority.jpg.asset.json";
import priority2 from "@/assets/section-priority-2.jpg.asset.json";
import priority3 from "@/assets/section-priority-3.jpg.asset.json";
import explain1 from "@/assets/section-explain.jpg.asset.json";
import explain2 from "@/assets/section-explain-2.jpg.asset.json";
import explain3 from "@/assets/section-explain-3.jpg.asset.json";
import messages1 from "@/assets/section-messages.jpg.asset.json";
import messages2 from "@/assets/section-messages-2.jpg.asset.json";
import messages3 from "@/assets/section-messages-3.jpg.asset.json";
import reports1 from "@/assets/section-reports.jpg.asset.json";
import reports2 from "@/assets/section-reports-2.jpg.asset.json";
import reports3 from "@/assets/section-reports-3.jpg.asset.json";
import brain from "@/assets/neurotriage-brain-photo.jpg.asset.json";
import clinician from "@/assets/neurotriage-clinician-photo.jpg.asset.json";

export type Photo = { url: string; alt: string };
export type SectionName = "acquisition" | "priority" | "explain" | "messages" | "reports";

const p = (asset: { url: string }, alt: string): Photo => ({ url: asset.url, alt });

/** Every section has the same number of photos, so one starting position rotates them all. */
export const PHOTOS_PER_SECTION = 3;

export const SECTION_PHOTOS: Record<SectionName, readonly Photo[]> = {
  acquisition: [
    p(acquisition1, "CT scanner in a bright hospital imaging room"),
    p(acquisition2, "Radiographer settling a patient on a CT scanner table"),
    p(acquisition3, "CT control desk looking through the window at the scanner"),
  ],
  priority: [
    p(priority1, "Radiologist reviewing head CT images on two monitors"),
    p(priority2, "Emergency team walking quickly down a hospital corridor"),
    p(priority3, "Neurologist studying a head CT image on a wall screen"),
  ],
  explain: [
    p(explain1, "Doctor pointing at a brain CT slice on a monitor"),
    p(explain2, "Grid of head CT slices on a radiology workstation monitor"),
    p(explain3, "Two radiologists discussing a brain scan on a monitor"),
  ],
  messages: [
    p(messages1, "Doctor talking reassuringly with a patient"),
    p(messages2, "Nurse showing a patient information on a tablet"),
    p(messages3, "Man at home reading a message on his phone"),
  ],
  reports: [
    p(reports1, "Patient walking in a hospital garden with a physiotherapist"),
    p(reports2, "Doctor going through a printed report with a patient"),
    p(reports3, "Patient doing hand exercises with a physiotherapist"),
  ],
};

/** The photo a section shows on a visit that starts at `start`; it changes whenever `start` changes. */
export function sectionPhoto(section: SectionName, start: number): Photo {
  const pool = SECTION_PHOTOS[section];
  const photo = pool[(start + Object.keys(SECTION_PHOTOS).indexOf(section)) % pool.length];
  if (!photo) throw new Error("No photo available");
  return photo;
}

/** Photos that swipe past on the sign-in screen. */
export const SIGN_IN_PHOTOS: readonly Photo[] = [
  p(brain, "Radiology team at work"),
  p(acquisition1, "CT scanner in a bright hospital imaging room"),
  p(explain3, "Two radiologists discussing a brain scan on a monitor"),
  p(clinician, "Clinician securely reviewing patient information"),
  p(priority2, "Emergency team walking quickly down a hospital corridor"),
  p(explain2, "Grid of head CT slices on a radiology workstation monitor"),
  p(messages2, "Nurse showing a patient information on a tablet"),
  p(reports3, "Patient doing hand exercises with a physiotherapist"),
];
