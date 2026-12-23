ALTER TABLE "checks" ADD COLUMN "started_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Written by hand: checks from before this column started when they were created.
UPDATE "checks" SET "started_at" = "created_at";
