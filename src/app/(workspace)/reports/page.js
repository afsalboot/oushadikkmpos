import ReportCategoryScrollEnhancer from "@/components/ReportCategoryScrollEnhancer";
import ReportsWorkspace from "@/components/ReportsWorkspace";

export default async function Page({ searchParams }) {
  // ReportsWorkspace checks the id against its report list and falls back to the overview.
  const report = (await searchParams)?.report;
  const initialReport = typeof report === "string" && /^[a-z-]{2,40}$/.test(report) ? report : "overview";
  return (
    <>
      <ReportCategoryScrollEnhancer />
      <ReportsWorkspace initialReport={initialReport} />
    </>
  );
}
