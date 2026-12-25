/**
 * Search and filters for a long "My work". Everything happens in the browser, and the choice is
 * kept in this tab: it can name a client, so it doesn't belong in the address.
 */
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { Button } from "@/components/ui/button";
import en from "@/locales/en.json";
import { useKeptText } from "./use-kept-text";
import { engagementsQuery, type ItemState, type ListedItem, titleOf } from "./work-items";

/** Up to here a list can be read at a glance. */
const SHORT = 10;
const STATES = Object.keys(en.work.states) as ItemState[];
/** Empty means all of them. */
type Choice = { words: string; state: ItemState | ""; engagement: string };

/** What the tab kept, as far as it still makes sense. */
function choiceIn(kept: string, items: readonly ListedItem[]): Choice {
  let found: Record<string, unknown> = {};
  try {
    found = Object(JSON.parse(kept || "{}"));
  } catch {
    // Then nothing was chosen.
  }
  const { words, state, engagement } = found;
  return {
    words: typeof words === "string" ? words : "",
    state: STATES.find((one) => one === state) ?? "",
    engagement: items.find((item) => item.engagement === engagement)?.engagement ?? "",
  };
}

export function useNarrowList(items: readonly ListedItem[] | undefined, personId: string) {
  const { t } = useTranslation();
  const { data: engagements = [] } = useQuery(engagementsQuery);
  const [kept, keep] = useKeptText(`groundwork:work-list:${personId}`);
  const search = useRef<HTMLInputElement>(null);
  if (!items || items.length <= SHORT) return { shown: items, fields: null };

  const choice = choiceIn(kept, items);
  const change = (part: Partial<Choice>) => keep(JSON.stringify({ ...choice, ...part }));
  const clientOf = new Map(engagements.map(({ code, clientName }) => [code, clientName]));
  const words = choice.words.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((item) => {
    if (choice.state && item.state !== choice.state) return false;
    if (choice.engagement && item.engagement !== choice.engagement) return false;
    const { engagement } = item;
    const text = [titleOf(t, item), engagement, clientOf.get(engagement)].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const isNarrowed = words.length > 0 || choice.state !== "" || choice.engagement !== "";
  const codes = [...new Set(items.map(({ engagement }) => engagement))].sort();
  const fields = (
    <search className="grid gap-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] max-sm:[&>:first-child]:col-span-2">
        <TextField
          ref={search}
          type="search"
          label={t("work.find.search")}
          value={choice.words}
          onChange={(event) => change({ words: event.target.value })}
        />
        <SelectField
          label={t("work.state")}
          name="state"
          value={choice.state}
          onChange={({ target }) =>
            change({ state: STATES.find((one) => one === target.value) ?? "" })
          }
          options={[
            { value: "", text: t("work.find.anyState") },
            ...STATES.map((state) => ({ value: state, text: t(`work.states.${state}`) })),
          ]}
        />
        <SelectField
          label={t("work.engagement")}
          name="engagement"
          value={choice.engagement}
          onChange={(event) => change({ engagement: event.target.value })}
          options={[
            { value: "", text: t("work.find.anyEngagement") },
            ...codes.map((code) => {
              const client = clientOf.get(code);
              return { value: code, text: client ? t("work.about", { code, client }) : code };
            }),
          ]}
        />
      </div>
      <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {/* Always there, so that screen readers read out what changes in it. */}
        <p role="status">
          {isNarrowed
            ? t("work.find.shown", { shown: shown.length, count: items.length })
            : t("work.find.count", { count: items.length })}
          {isNarrowed && shown.length === 0 && ` ${t("work.find.nothing")}`}
        </p>
        {isNarrowed && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              keep("");
              // This button goes away.
              search.current?.focus();
            }}
          >
            {t("work.find.all")}
          </Button>
        )}
      </div>
    </search>
  );
  return { shown, fields };
}
