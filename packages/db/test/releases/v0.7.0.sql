-- The schema of v0.7.0, as `drizzle-kit export` writes it from that tag.
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);

CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"impersonated_by" text,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);

CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"username" text NOT NULL,
	"display_username" text,
	"normalized_email" text,
	"currency" text DEFAULT 'USD' NOT NULL,
	"date_format" text DEFAULT 'MM/DD/YYYY' NOT NULL,
	"role" text,
	"banned" boolean,
	"ban_reason" text,
	"ban_expires" timestamp,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_username_unique" UNIQUE("username"),
	CONSTRAINT "user_normalized_email_unique" UNIQUE("normalized_email")
);

CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "collection" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"item_id" text NOT NULL,
	"order_id" text,
	"status" text DEFAULT 'Owned' NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"release_id" uuid,
	"score" numeric(3, 1) DEFAULT '0.0' NOT NULL,
	"price" bigint DEFAULT 0 NOT NULL,
	"shop" text DEFAULT '' NOT NULL,
	"order_date" date,
	"payment_date" date,
	"shipping_date" date,
	"collection_date" date,
	"shipping_method" text DEFAULT 'n/a' NOT NULL,
	"sold_for" bigint,
	"sold_date" date,
	"tags" text[] NOT NULL,
	"condition" text DEFAULT 'New' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "data_transfer_import" (
	"user_id" text PRIMARY KEY NOT NULL,
	"import_id" text NOT NULL,
	"job_id" text NOT NULL,
	"file_name" text NOT NULL,
	"archive" jsonb,
	"status" text DEFAULT 'queued' NOT NULL,
	"phase" text DEFAULT 'queued' NOT NULL,
	"report" jsonb,
	"imported_orders" integer DEFAULT 0 NOT NULL,
	"imported_collection_items" integer DEFAULT 0 NOT NULL,
	"failed_collection_items" integer DEFAULT 0 NOT NULL,
	"error" text,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "entry" (
	"id" text PRIMARY KEY NOT NULL,
	"external_id" integer,
	"source" text DEFAULT 'mfc' NOT NULL,
	"category" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "entry_to_item" (
	"entry_id" text NOT NULL,
	"item_id" text NOT NULL,
	"role" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "item" (
	"id" text PRIMARY KEY NOT NULL,
	"external_id" integer,
	"source" text DEFAULT 'mfc' NOT NULL,
	"title" text NOT NULL,
	"category" text,
	"version" text[],
	"scale" text DEFAULT 'n/a' NOT NULL,
	"height" integer,
	"width" integer,
	"depth" integer,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "item_release" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" text NOT NULL,
	"date" date NOT NULL,
	"type" text,
	"price" bigint,
	"price_currency" text,
	"barcode" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "order" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"shop" text DEFAULT '' NOT NULL,
	"order_date" date,
	"release_date" date,
	"payment_date" date,
	"shipping_date" date,
	"collection_date" date,
	"shipping_method" text DEFAULT 'n/a' NOT NULL,
	"status" text DEFAULT 'Ordered' NOT NULL,
	"shipping_fee" bigint DEFAULT 0 NOT NULL,
	"taxes" bigint DEFAULT 0 NOT NULL,
	"duties" bigint DEFAULT 0 NOT NULL,
	"tariffs" bigint DEFAULT 0 NOT NULL,
	"misc_fees" bigint DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "sync_session" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"sync_type" text NOT NULL,
	"job_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"status_message" text DEFAULT '' NOT NULL,
	"order_id" text,
	"total_items" integer DEFAULT 0 NOT NULL,
	"success_count" integer DEFAULT 0 NOT NULL,
	"fail_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"completed_at" timestamp
);

CREATE TABLE "sync_session_item" (
	"id" text PRIMARY KEY NOT NULL,
	"sync_session_id" text NOT NULL,
	"item_external_id" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"error_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "collection" ADD CONSTRAINT "collection_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "collection" ADD CONSTRAINT "collection_item_id_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."item"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "collection" ADD CONSTRAINT "collection_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "collection" ADD CONSTRAINT "collection_release_id_item_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."item_release"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "data_transfer_import" ADD CONSTRAINT "data_transfer_import_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "entry_to_item" ADD CONSTRAINT "entry_to_item_entry_id_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entry"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "entry_to_item" ADD CONSTRAINT "entry_to_item_item_id_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."item"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "item_release" ADD CONSTRAINT "item_release_item_id_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."item"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "order" ADD CONSTRAINT "order_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "sync_session" ADD CONSTRAINT "sync_session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "sync_session" ADD CONSTRAINT "sync_session_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "sync_session_item" ADD CONSTRAINT "sync_session_item_sync_session_id_sync_session_id_fk" FOREIGN KEY ("sync_session_id") REFERENCES "public"."sync_session"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");
CREATE INDEX "collection_user_id_status_created_at_idx" ON "collection" USING btree ("user_id","status","created_at" DESC NULLS LAST);
CREATE INDEX "collection_user_id_item_id_idx" ON "collection" USING btree ("user_id","item_id");
CREATE INDEX "collection_owned_user_id_item_id_idx" ON "collection" USING btree ("user_id","item_id") WHERE "collection"."status" = 'Owned';
CREATE INDEX "collection_owned_user_id_shop_idx" ON "collection" USING btree ("user_id","shop") WHERE "collection"."status" = 'Owned' AND "collection"."shop" <> '';
CREATE INDEX "collection_order_id_user_id_idx" ON "collection" USING btree ("order_id","user_id");
CREATE INDEX "entry_name_category_idx" ON "entry" USING btree ("name","category");
CREATE INDEX "entry_name_trgm_idx" ON "entry" USING gin ("name" gin_trgm_ops);
CREATE UNIQUE INDEX "entry_source_external_id_idx" ON "entry" USING btree ("source","external_id");
CREATE UNIQUE INDEX "entry_to_item_entry_id_item_id_idx" ON "entry_to_item" USING btree ("entry_id","item_id");
CREATE INDEX "entry_to_item_item_id_idx" ON "entry_to_item" USING btree ("item_id");
CREATE INDEX "entry_to_item_item_id_entry_id_idx" ON "entry_to_item" USING btree ("item_id","entry_id");
CREATE UNIQUE INDEX "item_source_external_id_idx" ON "item" USING btree ("source","external_id");
CREATE INDEX "item_title_trgm_idx" ON "item" USING gin ("title" gin_trgm_ops);
CREATE INDEX "item_release_item_id_date_created_at_idx" ON "item_release" USING btree ("item_id","date" DESC NULLS LAST,"created_at" DESC NULLS LAST);
CREATE INDEX "item_release_date_item_id_idx" ON "item_release" USING btree ("date","item_id");
CREATE INDEX "order_user_id_release_date_idx" ON "order" USING btree ("user_id","release_date");
CREATE INDEX "order_user_id_status_release_date_idx" ON "order" USING btree ("user_id","status","release_date");
CREATE INDEX "order_user_id_created_at_idx" ON "order" USING btree ("user_id","created_at" DESC NULLS LAST);
CREATE INDEX "sync_session_job_id_user_id_idx" ON "sync_session" USING btree ("job_id","user_id");
CREATE INDEX "sync_session_user_id_status_idx" ON "sync_session" USING btree ("user_id","status");
CREATE INDEX "sync_session_user_id_created_at_idx" ON "sync_session" USING btree ("user_id","created_at" DESC NULLS LAST);
CREATE INDEX "sync_session_item_session_id_external_id_idx" ON "sync_session_item" USING btree ("sync_session_id","item_external_id");
CREATE INDEX "sync_session_item_session_id_status_idx" ON "sync_session_item" USING btree ("sync_session_id","status");
