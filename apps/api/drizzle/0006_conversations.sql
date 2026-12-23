ALTER TYPE "public"."outcome" ADD VALUE 'fine_as_it_is';--> statement-breakpoint
CREATE TABLE "playbook_sections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"section" text NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "playbook_sections_documentId_section_unique" UNIQUE("document_id","section")
);
--> statement-breakpoint
ALTER TABLE "playbook_sections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP INDEX "mentor_threads_work_item_id_index";--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD COLUMN "rule_id" uuid;--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD COLUMN "rule_version_id" uuid;--> statement-breakpoint
-- Written by hand, down to the last DELETE: a thread was about one finding and is now about
-- a rule. The rule is the finding's.
UPDATE "mentor_threads" t SET "rule_id" = v."rule_id", "rule_version_id" = v."id"
  FROM "findings" f JOIN "rule_versions" v ON v."id" = f."rule_version_id"
  WHERE f."id" = t."finding_id";--> statement-breakpoint
-- Threads about the same rule in the same item become one: the one that got furthest, and
-- of those one that is still going on.
CREATE TEMPORARY TABLE "merged_threads" ON COMMIT DROP AS
  SELECT "id", first_value("id") OVER (PARTITION BY "work_item_id", "rule_id"
    ORDER BY "level" DESC, "state" = 'closed', "created_at", "id") AS "into"
  FROM "mentor_threads";--> statement-breakpoint
DELETE FROM "merged_threads" WHERE "id" = "into";--> statement-breakpoint
UPDATE "mentor_messages" m SET "thread_id" = t."into"
  FROM "merged_threads" t WHERE t."id" = m."thread_id";--> statement-breakpoint
-- An event stays counted as it was. It only loses the link, which is unique per outcome.
UPDATE "evidence_events" e SET "thread_id" = NULL
  FROM "merged_threads" t WHERE t."id" = e."thread_id";--> statement-breakpoint
DELETE FROM "mentor_threads" WHERE "id" IN (SELECT "id" FROM "merged_threads");--> statement-breakpoint
ALTER TABLE "mentor_threads" ALTER COLUMN "rule_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "mentor_threads" ALTER COLUMN "rule_version_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "playbook_documents" ADD COLUMN "name" text;--> statement-breakpoint
-- Written by hand: a document is called by its key until the playbook is loaded again.
UPDATE "playbook_documents" SET "name" = "key";--> statement-breakpoint
ALTER TABLE "playbook_documents" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "playbook_sections" ADD CONSTRAINT "playbook_sections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playbook_sections" ADD CONSTRAINT "playbook_sections_document_id_playbook_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."playbook_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD CONSTRAINT "mentor_threads_rule_id_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD CONSTRAINT "mentor_threads_rule_version_id_rule_versions_id_fk" FOREIGN KEY ("rule_version_id") REFERENCES "public"."rule_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD CONSTRAINT "mentor_threads_workItemId_ruleId_unique" UNIQUE("work_item_id","rule_id");--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "fine_as_it_is_never_counts" CHECK (outcome::text <> 'fine_as_it_is');--> statement-breakpoint
CREATE POLICY "members_read" ON "playbook_sections" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "playbook_sections" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
ALTER TABLE "mentor_threads" DROP CONSTRAINT "mentor_threads_findingId_unique";--> statement-breakpoint
ALTER TABLE "mentor_threads" DROP CONSTRAINT "mentor_threads_finding_id_findings_id_fk";
--> statement-breakpoint
ALTER TABLE "mentor_threads" DROP COLUMN "finding_id";