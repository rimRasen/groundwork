/** Says why something couldn't be read, with a button to try again. */
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { errorText } from "@/error-text";

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
      {errorText(t, error)}
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        {t("actions.tryAgain")}
      </Button>
    </div>
  );
}
