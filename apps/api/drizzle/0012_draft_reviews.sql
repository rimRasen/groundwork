CREATE TYPE "public"."certainty" AS ENUM('not_sure', 'fairly_sure', 'very_sure');--> statement-breakpoint
CREATE TYPE "public"."draft_decision" AS ENUM('send', 'fix', 'reject');--> statement-breakpoint
CREATE TABLE "draft_review_marks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"location" text NOT NULL,
	"span" jsonb,
	"quote" text,
	"reason" text NOT NULL,
	"certainty" "certainty" NOT NULL,
	"caught" text[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "one_mark_per_place" UNIQUE NULLS NOT DISTINCT("review_id","location","span")
);
--> statement-breakpoint
ALTER TABLE "draft_review_marks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "draft_review_problems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"rule" text NOT NULL,
	"caught" boolean NOT NULL,
	"level" smallint,
	CONSTRAINT "draft_review_problems_reviewId_rule_unique" UNIQUE("review_id","rule"),
	CONSTRAINT "only_missed_has_level" CHECK (caught = (level is null)),
	CONSTRAINT "hint_level_0_to_3" CHECK (level between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "draft_review_problems" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "draft_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"exercise_id" text NOT NULL,
	"type" "work_type" NOT NULL,
	"attempt" integer NOT NULL,
	"draft_version" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decision" "draft_decision",
	"finished_at" timestamp with time zone,
	CONSTRAINT "draft_reviews_juniorId_exerciseId_attempt_unique" UNIQUE("junior_id","exercise_id","attempt"),
	CONSTRAINT "draft_review_attempt_from_1" CHECK (attempt >= 1),
	CONSTRAINT "finished_has_decision" CHECK ((finished_at is null) = (decision is null))
);
--> statement-breakpoint
ALTER TABLE "draft_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "draft_review_marks" ADD CONSTRAINT "draft_review_marks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_review_marks" ADD CONSTRAINT "draft_review_marks_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_review_marks" ADD CONSTRAINT "draft_review_marks_review_id_draft_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."draft_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_review_problems" ADD CONSTRAINT "draft_review_problems_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_review_problems" ADD CONSTRAINT "draft_review_problems_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_review_problems" ADD CONSTRAINT "draft_review_problems_review_id_draft_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."draft_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_reviews" ADD CONSTRAINT "draft_reviews_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "draft_reviews" ADD CONSTRAINT "draft_reviews_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_open_draft_review" ON "draft_reviews" USING btree ("junior_id","exercise_id") WHERE finished_at is null;--> statement-breakpoint
CREATE POLICY "owner_reads" ON "draft_review_marks" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()));--> statement-breakpoint
CREATE POLICY "owner_writes_open" ON "draft_review_marks" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and exists (select 1 from draft_reviews r where r.id = review_id and r.finished_at is null)) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and exists (select 1 from draft_reviews r where r.id = review_id and r.finished_at is null));--> statement-breakpoint
CREATE POLICY "owner_reads" ON "draft_review_problems" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()));--> statement-breakpoint
CREATE POLICY "owner_adds_open" ON "draft_review_problems" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and exists (select 1 from draft_reviews r where r.id = review_id and r.finished_at is null));--> statement-breakpoint
CREATE POLICY "owner_takes_hints" ON "draft_review_problems" AS PERMISSIVE FOR UPDATE TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and exists (select 1 from draft_reviews r where r.id = review_id and r.finished_at is not null));--> statement-breakpoint
CREATE POLICY "owner_reads" ON "draft_reviews" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()));--> statement-breakpoint
CREATE POLICY "owner_starts" ON "draft_reviews" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and finished_at is null);--> statement-breakpoint
CREATE POLICY "owner_changes_open" ON "draft_reviews" AS PERMISSIVE FOR UPDATE TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and finished_at is null) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()));--> statement-breakpoint
CREATE POLICY "owner_deletes_open" ON "draft_reviews" AS PERMISSIVE FOR DELETE TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and finished_at is null);--> statement-breakpoint
-- Written by hand: once a review is finished, its result stays as it is. Only the hint level
-- of a missed problem may change, and only upwards.
CREATE FUNCTION draft_review_problem_only_goes_up() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN
  IF NEW.level IS NULL OR OLD.level IS NULL OR NEW.level <= OLD.level
    OR to_jsonb(NEW) - 'level' <> to_jsonb(OLD) - 'level' THEN
    RAISE EXCEPTION 'only the hint level of a missed problem can change, and only go up';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER "only_goes_up" BEFORE UPDATE ON "draft_review_problems"
  FOR EACH ROW EXECUTE FUNCTION draft_review_problem_only_goes_up();
