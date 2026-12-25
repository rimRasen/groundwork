/** Which words of an example repeat the work, so that the admin knows what to change. */
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api";

export function Repeated({ error }: { error: unknown }) {
  const { t } = useTranslation();
  const repeated = error instanceof ApiError ? error.repeated : [];
  if (repeated.length === 0) return null;
  return (
    <div className="text-sm">
      <p>{t("missed.repeated")}</p>
      <ul className="mt-1 list-disc pl-5 wrap-anywhere">
        {repeated.map((words) => (
          <li key={words}>{t("missed.quote", { text: words })}</li>
        ))}
      </ul>
    </div>
  );
}
