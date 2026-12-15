CREATE TABLE "discount_programs" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"levels" jsonb NOT NULL,
	"validity_months" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "points_programs" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"percent" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reward_wallets" (
	"user_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"spent_minor" bigint DEFAULT 0 NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"last_purchase_at" timestamp with time zone,
	CONSTRAINT "reward_wallets_user_id_business_id_pk" PRIMARY KEY("user_id","business_id")
);
--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "ink_color" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "max_bill_minor" integer DEFAULT 1000000 NOT NULL;--> statement-breakpoint
ALTER TABLE "stamp_events" ADD COLUMN "bill_minor" integer;--> statement-breakpoint
ALTER TABLE "stamp_events" ADD COLUMN "discount_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "stamp_events" ADD COLUMN "points_used" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "stamp_events" ADD COLUMN "points_earned" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "stamp_events" ADD COLUMN "wallet_delta" jsonb;--> statement-breakpoint
ALTER TABLE "stamp_programs" ADD COLUMN "enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "stamp_programs" ADD COLUMN "stamp_per" text DEFAULT 'visit' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "member_code" text;--> statement-breakpoint
ALTER TABLE "discount_programs" ADD CONSTRAINT "discount_programs_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "points_programs" ADD CONSTRAINT "points_programs_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_wallets" ADD CONSTRAINT "reward_wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_wallets" ADD CONSTRAINT "reward_wallets_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_member_code_unique" UNIQUE("member_code");