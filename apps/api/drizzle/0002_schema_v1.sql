CREATE TYPE "public"."check_status" AS ENUM('running', 'done', 'failed');--> statement-breakpoint
CREATE TYPE "public"."check_trigger" AS ENUM('check', 'submit');--> statement-breakpoint
CREATE TYPE "public"."dispute_status" AS ENUM('open', 'upheld', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."evidence_kind" AS ENUM('first_draft', 'coaching', 'practice');--> statement-breakpoint
CREATE TYPE "public"."evidence_result" AS ENUM('correct', 'error');--> statement-breakpoint
CREATE TYPE "public"."evidence_status" AS ENUM('counted', 'corrected', 'not_scored');--> statement-breakpoint
CREATE TYPE "public"."finding_kind" AS ENUM('problem', 'question');--> statement-breakpoint
CREATE TYPE "public"."message_author" AS ENUM('mentor', 'junior');--> statement-breakpoint
CREATE TYPE "public"."message_source" AS ENUM('template', 'generated', 'typed');--> statement-breakpoint
CREATE TYPE "public"."outcome" AS ENUM('fixed_after_flag', 'fixed_after_question', 'fixed_after_pointer', 'revealed', 'short_on_time', 'overridden', 'disputed_upheld', 'disputed_rejected');--> statement-breakpoint
CREATE TYPE "public"."report_state" AS ENUM('draft', 'shared', 'commented', 'final');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('junior', 'manager', 'admin');--> statement-breakpoint
CREATE TYPE "public"."thread_state" AS ENUM('open', 'waiting', 'disputed', 'closed');--> statement-breakpoint
CREATE TYPE "public"."trend" AS ENUM('improving', 'slipping', 'no_clear_change', 'not_enough_evidence');--> statement-breakpoint
CREATE TYPE "public"."viewed_thing" AS ENUM('junior_page', 'report');--> statement-breakpoint
CREATE TYPE "public"."work_item_status" AS ENUM('draft', 'submitted', 'closed');--> statement-breakpoint
CREATE TYPE "public"."work_type" AS ENUM('email', 'workpaper');--> statement-breakpoint
CREATE TABLE "checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"revision_id" uuid NOT NULL,
	"trigger" "check_trigger" NOT NULL,
	"status" "check_status" DEFAULT 'running' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "checks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "clients_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
ALTER TABLE "clients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "disputes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"finding_id" uuid NOT NULL,
	"reason" text,
	"status" "dispute_status" DEFAULT 'open' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "disputes_findingId_unique" UNIQUE("finding_id")
);
--> statement-breakpoint
ALTER TABLE "disputes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "engagement_workpapers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"engagement_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"title" text NOT NULL,
	CONSTRAINT "engagement_workpapers_engagementId_reference_unique" UNIQUE("engagement_id","reference")
);
--> statement-breakpoint
ALTER TABLE "engagement_workpapers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "engagements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"code" text NOT NULL,
	"period_end" date NOT NULL,
	"audit_report_signed_on" date,
	CONSTRAINT "engagements_organizationId_code_unique" UNIQUE("organization_id","code")
);
--> statement-breakpoint
ALTER TABLE "engagements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "evidence_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"rule_version_id" uuid NOT NULL,
	"work_item_id" uuid,
	"check_id" uuid,
	"thread_id" uuid,
	"kind" "evidence_kind" NOT NULL,
	"result" "evidence_result",
	"outcome" "outcome",
	"lines_total" integer,
	"lines_failed" integer,
	"status" "evidence_status" DEFAULT 'counted' NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "result_or_outcome" CHECK (case when kind = 'coaching' then outcome is not null and result is null
        else result is not null and outcome is null end)
);
--> statement-breakpoint
ALTER TABLE "evidence_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"rule_version_id" uuid NOT NULL,
	"kind" "finding_kind" NOT NULL,
	"location" text NOT NULL,
	"span" jsonb,
	"quote" text,
	"confidence" real
);
--> statement-breakpoint
ALTER TABLE "findings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "firm_staff" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"initials" text NOT NULL,
	"user_id" uuid,
	CONSTRAINT "firm_staff_organizationId_initials_unique" UNIQUE("organization_id","initials")
);
--> statement-breakpoint
ALTER TABLE "firm_staff" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "manager_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"manager_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manager_assignments_organizationId_managerId_juniorId_unique" UNIQUE("organization_id","manager_id","junior_id")
);
--> statement-breakpoint
ALTER TABLE "manager_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_organizationId_userId_unique" UNIQUE("organization_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mentor_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"author" "message_author" NOT NULL,
	"level" smallint NOT NULL,
	"source" "message_source" NOT NULL,
	"body" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mentor_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mentor_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"work_item_id" uuid NOT NULL,
	"finding_id" uuid NOT NULL,
	"state" "thread_state" DEFAULT 'open' NOT NULL,
	"level" smallint DEFAULT 0 NOT NULL,
	"outcome" "outcome",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "mentor_threads_findingId_unique" UNIQUE("finding_id"),
	CONSTRAINT "level_0_to_3" CHECK (level between 0 and 3),
	CONSTRAINT "closed_has_outcome" CHECK ((state = 'closed') = (outcome is not null))
);
--> statement-breakpoint
ALTER TABLE "mentor_threads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "opportunities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"rule_version_id" uuid NOT NULL,
	"lines_total" integer,
	"lines_failed" integer,
	CONSTRAINT "opportunities_checkId_ruleVersionId_unique" UNIQUE("check_id","rule_version_id")
);
--> statement-breakpoint
ALTER TABLE "opportunities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "playbook_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"path" text NOT NULL,
	CONSTRAINT "playbook_documents_organizationId_key_unique" UNIQUE("organization_id","key")
);
--> statement-breakpoint
ALTER TABLE "playbook_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "readiness_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"manager_id" uuid,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"state" "report_state" DEFAULT 'draft' NOT NULL,
	"content" jsonb NOT NULL,
	"junior_comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finalized_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "readiness_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rule_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"skill_id" uuid NOT NULL,
	"content" jsonb NOT NULL,
	"scored" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rule_versions_ruleId_version_unique" UNIQUE("rule_id","version")
);
--> statement-breakpoint
ALTER TABLE "rule_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rules_organizationId_key_unique" UNIQUE("organization_id","key")
);
--> statement-breakpoint
ALTER TABLE "rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "self_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"work_item_id" uuid NOT NULL,
	"looks_clean" boolean NOT NULL,
	"marks" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "self_reviews_workItemId_unique" UNIQUE("work_item_id")
);
--> statement-breakpoint
ALTER TABLE "self_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "skill_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"month" date NOT NULL,
	"opportunities" integer NOT NULL,
	"problems" integer NOT NULL,
	"trend" "trend" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_snapshots_juniorId_skillId_month_unique" UNIQUE("junior_id","skill_id","month"),
	CONSTRAINT "problems_within_opportunities" CHECK (problems between 0 and opportunities)
);
--> statement-breakpoint
ALTER TABLE "skill_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"area" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	CONSTRAINT "skills_organizationId_key_unique" UNIQUE("organization_id","key")
);
--> statement-breakpoint
ALTER TABLE "skills" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "view_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"viewer_id" uuid,
	"viewed" "viewed_thing" NOT NULL,
	"report_id" uuid,
	"viewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "view_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "work_item_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"work_item_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"content" jsonb,
	"is_first_draft" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_item_revisions_workItemId_number_unique" UNIQUE("work_item_id","number")
);
--> statement-breakpoint
ALTER TABLE "work_item_revisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "work_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"engagement_id" uuid NOT NULL,
	"type" "work_type" NOT NULL,
	"status" "work_item_status" DEFAULT 'draft' NOT NULL,
	"ai_assisted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"text_cleared_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "work_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "checks" ADD CONSTRAINT "checks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checks" ADD CONSTRAINT "checks_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checks" ADD CONSTRAINT "checks_revision_id_work_item_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."work_item_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_finding_id_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "public"."findings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_workpapers" ADD CONSTRAINT "engagement_workpapers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_workpapers" ADD CONSTRAINT "engagement_workpapers_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "evidence_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "evidence_events_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "evidence_events_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "evidence_events_rule_id_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "evidence_events_rule_version_id_rule_versions_id_fk" FOREIGN KEY ("rule_version_id") REFERENCES "public"."rule_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "evidence_events_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "evidence_events_check_id_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_events" ADD CONSTRAINT "evidence_events_thread_id_mentor_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."mentor_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_check_id_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "findings" ADD CONSTRAINT "findings_rule_version_id_rule_versions_id_fk" FOREIGN KEY ("rule_version_id") REFERENCES "public"."rule_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "firm_staff" ADD CONSTRAINT "firm_staff_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "firm_staff" ADD CONSTRAINT "firm_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manager_assignments" ADD CONSTRAINT "manager_assignments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manager_assignments" ADD CONSTRAINT "manager_assignments_manager_id_users_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manager_assignments" ADD CONSTRAINT "manager_assignments_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_messages" ADD CONSTRAINT "mentor_messages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_messages" ADD CONSTRAINT "mentor_messages_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_messages" ADD CONSTRAINT "mentor_messages_thread_id_mentor_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."mentor_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD CONSTRAINT "mentor_threads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD CONSTRAINT "mentor_threads_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD CONSTRAINT "mentor_threads_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mentor_threads" ADD CONSTRAINT "mentor_threads_finding_id_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "public"."findings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_check_id_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_rule_version_id_rule_versions_id_fk" FOREIGN KEY ("rule_version_id") REFERENCES "public"."rule_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playbook_documents" ADD CONSTRAINT "playbook_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "readiness_reports" ADD CONSTRAINT "readiness_reports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "readiness_reports" ADD CONSTRAINT "readiness_reports_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "readiness_reports" ADD CONSTRAINT "readiness_reports_manager_id_users_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_rule_id_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rules" ADD CONSTRAINT "rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_reviews" ADD CONSTRAINT "self_reviews_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_reviews" ADD CONSTRAINT "self_reviews_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_reviews" ADD CONSTRAINT "self_reviews_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_snapshots" ADD CONSTRAINT "skill_snapshots_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_snapshots" ADD CONSTRAINT "skill_snapshots_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_snapshots" ADD CONSTRAINT "skill_snapshots_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skills" ADD CONSTRAINT "skills_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "view_log" ADD CONSTRAINT "view_log_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "view_log" ADD CONSTRAINT "view_log_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "view_log" ADD CONSTRAINT "view_log_viewer_id_users_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "view_log" ADD CONSTRAINT "view_log_report_id_readiness_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."readiness_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_revisions" ADD CONSTRAINT "work_item_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_revisions" ADD CONSTRAINT "work_item_revisions_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_item_revisions" ADD CONSTRAINT "work_item_revisions_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_items" ADD CONSTRAINT "work_items_engagement_id_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."engagements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checks_revision_id_index" ON "checks" USING btree ("revision_id");--> statement-breakpoint
CREATE INDEX "evidence_events_junior_id_skill_id_occurred_at_index" ON "evidence_events" USING btree ("junior_id","skill_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "first_draft_once" ON "evidence_events" USING btree ("work_item_id","rule_id") WHERE kind = 'first_draft';--> statement-breakpoint
CREATE UNIQUE INDEX "coaching_outcome_once" ON "evidence_events" USING btree ("thread_id","outcome") WHERE kind = 'coaching';--> statement-breakpoint
CREATE INDEX "findings_check_id_index" ON "findings" USING btree ("check_id");--> statement-breakpoint
CREATE INDEX "manager_assignments_junior_id_index" ON "manager_assignments" USING btree ("junior_id");--> statement-breakpoint
CREATE INDEX "members_user_id_index" ON "members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mentor_messages_thread_id_created_at_index" ON "mentor_messages" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "mentor_threads_work_item_id_index" ON "mentor_threads" USING btree ("work_item_id");--> statement-breakpoint
CREATE INDEX "readiness_reports_junior_id_index" ON "readiness_reports" USING btree ("junior_id");--> statement-breakpoint
CREATE INDEX "view_log_junior_id_viewed_at_index" ON "view_log" USING btree ("junior_id","viewed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "one_first_draft" ON "work_item_revisions" USING btree ("work_item_id") WHERE is_first_draft;--> statement-breakpoint
CREATE INDEX "work_items_junior_id_updated_at_index" ON "work_items" USING btree ("junior_id","updated_at");--> statement-breakpoint
CREATE POLICY "owner_only" ON "checks" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "members_read" ON "clients" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "clients" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "owner_only" ON "disputes" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "admins_decide" ON "disputes" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin')) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin'));--> statement-breakpoint
CREATE POLICY "members_read" ON "engagement_workpapers" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "engagement_workpapers" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "members_read" ON "engagements" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "engagements" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "owner_only" ON "evidence_events" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "owner_only" ON "findings" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "admins_read_disputed" ON "findings" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') and app_finding_disputed(id));--> statement-breakpoint
CREATE POLICY "members_read" ON "firm_staff" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "firm_staff" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "members_read" ON "manager_assignments" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "manager_assignments" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "members_read" ON "members" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "members" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "owner_only" ON "mentor_messages" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "owner_only" ON "mentor_threads" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "owner_only" ON "opportunities" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "members_read" ON "organizations" AS PERMISSIVE FOR SELECT TO public USING ((id = app_organization_id() and app_role() is not null) or app_is_system());--> statement-breakpoint
CREATE POLICY "members_read" ON "playbook_documents" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "playbook_documents" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "manager_writes" ON "readiness_reports" AS PERMISSIVE FOR ALL TO public USING (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id)) WITH CHECK (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id));--> statement-breakpoint
CREATE POLICY "junior_reads_shared" ON "readiness_reports" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and state <> 'draft');--> statement-breakpoint
CREATE POLICY "members_read" ON "rule_versions" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "rule_versions" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "members_read" ON "rules" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "rules" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "owner_only" ON "self_reviews" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "junior_and_manager_read" ON "skill_snapshots" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id)));--> statement-breakpoint
CREATE POLICY "jobs_write" ON "skill_snapshots" AS PERMISSIVE FOR ALL TO public USING ((app_is_system() and organization_id = app_organization_id())) WITH CHECK ((app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "members_read" ON "skills" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_write" ON "skills" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "colleagues_read" ON "users" AS PERMISSIVE FOR SELECT TO public USING (id = app_user_id() or app_same_organization(id));--> statement-breakpoint
CREATE POLICY "admins_delete" ON "users" AS PERMISSIVE FOR DELETE TO public USING (app_role() = 'admin' and app_same_organization(id));--> statement-breakpoint
CREATE POLICY "junior_and_viewer_read" ON "view_log" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (organization_id = app_organization_id() and app_role() is not null and viewer_id = app_user_id()));--> statement-breakpoint
CREATE POLICY "viewer_adds" ON "view_log" AS PERMISSIVE FOR INSERT TO public WITH CHECK (organization_id = app_organization_id() and app_role() is not null and viewer_id = app_user_id() and app_manages(junior_id));--> statement-breakpoint
CREATE POLICY "owner_only" ON "work_item_revisions" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "admins_read_disputed" ON "work_item_revisions" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') and app_revision_disputed(id));--> statement-breakpoint
CREATE POLICY "owner_only" ON "work_items" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));