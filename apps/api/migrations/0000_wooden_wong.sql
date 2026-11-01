CREATE TABLE "foundation_version" (
	"id" integer PRIMARY KEY NOT NULL,
	"version" integer NOT NULL
);
--> statement-breakpoint
INSERT INTO "foundation_version" ("id", "version") VALUES (1, 1);
