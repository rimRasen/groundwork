import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AS_CARDS } from "@/components/as-cards";
import { PageTitle } from "@/components/page-title";
import { AddPerson } from "@/components/people/add-person";
import { DeletePerson } from "@/components/people/delete-person";
import { Managers } from "@/components/people/managers";
import { peopleQuery } from "@/components/people/people";
import { ResetPassword } from "@/components/people/reset-password";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorText } from "@/error-text";
import { onlyFor } from "@/session";

export const Route = createFileRoute("/_signed-in/people")({
  beforeLoad: ({ context }) => onlyFor(context.person, "admin"),
  component: PeoplePage,
});

function PeoplePage() {
  const { t } = useTranslation();
  const { person: me, queryClient } = Route.useRouteContext();
  const { data: people, error, refetch } = useQuery(peopleQuery);
  // An object, so that the same message twice is still news.
  const [notice, setNotice] = useState<{ text: string }>();
  const noticeRef = useRef<HTMLParagraphElement>(null);
  // The button that was used may be gone, so the focus goes to what just happened.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);
  const onDone = (text: string) => {
    setNotice({ text });
    void queryClient.invalidateQueries({ queryKey: peopleQuery.queryKey });
  };
  const managers = people?.filter((person) => person.role === "manager") ?? [];
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle tab={t("nav.people")}>{t("nav.people")}</PageTitle>
        <AddPerson onDone={onDone} />
      </div>
      {notice && (
        <p
          ref={noticeRef}
          tabIndex={-1}
          className="rounded-md border bg-muted px-3 py-2 text-sm outline-none"
        >
          {notice.text}
        </p>
      )}
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          {errorText(t, error)}
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t("actions.tryAgain")}
          </Button>
        </div>
      )}
      {!people && !error && <p>{t("people.loading")}</p>}
      {people && (
        <Table className={AS_CARDS.table}>
          <TableHeader className={AS_CARDS.header}>
            <TableRow>
              <TableHead>{t("people.name")}</TableHead>
              <TableHead>{t("people.email")}</TableHead>
              <TableHead>{t("people.role")}</TableHead>
              <TableHead>{t("people.managers.heading")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("people.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className={AS_CARDS.body}>
            {people.map((person) => (
              <TableRow key={person.id} className={AS_CARDS.row}>
                <TableHead scope="row" className={AS_CARDS.title}>
                  {person.name}
                </TableHead>
                <TableCell className={AS_CARDS.cell} data-label={t("people.email")}>
                  {person.email}
                </TableCell>
                <TableCell className={AS_CARDS.cell} data-label={t("people.role")}>
                  {t(`roles.${person.role}`)}
                </TableCell>
                <TableCell className={AS_CARDS.cell} data-label={t("people.managers.heading")}>
                  {person.role === "junior" ? (
                    <Managers junior={person} managers={managers} onDone={onDone} />
                  ) : (
                    t("people.managers.none")
                  )}
                </TableCell>
                <TableCell className={AS_CARDS.buttons}>
                  {person.id === me.user.id ? (
                    <span className="text-muted-foreground">{t("people.you")}</span>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <ResetPassword person={person} onDone={onDone} />
                      <DeletePerson person={person} onDone={onDone} />
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <p className="text-sm text-muted-foreground">{t("people.privacy")}</p>
    </div>
  );
}
