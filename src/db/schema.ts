import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: text("password_hash"),
  status: varchar("status", { length: 24 }).notNull().default("active"),
  emailVerified: boolean("email_verified").notNull().default(false),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const userProfiles = pgTable("user_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  displayName: varchar("display_name", { length: 80 }).notNull().default("Creator"),
  avatarUrl: text("avatar_url"),
  timezone: varchar("timezone", { length: 80 }).notNull().default("UTC"),
  locale: varchar("locale", { length: 12 }).notNull().default("vi"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const roles = pgTable("roles", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 40 }).notNull().unique(),
  description: text("description").notNull().default(""),
  createdAt: createdAt(),
});

export const permissions = pgTable("permissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  description: text("description").notNull().default(""),
  createdAt: createdAt(),
});

export const userRoles = pgTable("user_roles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (table) => [uniqueIndex("user_roles_user_role_uq").on(table.userId, table.roleId)]);

export const rolePermissions = pgTable("role_permissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  permissionId: uuid("permission_id").notNull().references(() => permissions.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (table) => [uniqueIndex("role_permissions_role_permission_uq").on(table.roleId, table.permissionId)]);

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  userAgent: varchar("user_agent", { length: 500 }),
  ipHash: varchar("ip_hash", { length: 64 }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (table) => [index("sessions_user_active_idx").on(table.userId, table.expiresAt)]);

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  bucketKey: varchar("bucket_key", { length: 64 }).primaryKey(),
  attemptCount: integer("attempt_count").notNull().default(0),
  resetsAt: timestamp("resets_at", { withTimezone: true }).notNull(),
  updatedAt: updatedAt(),
}, (table) => [index("rate_limit_resets_idx").on(table.resetsAt)]);

export const oauthAccounts = pgTable("oauth_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: varchar("provider", { length: 40 }).notNull(),
  providerAccountId: varchar("provider_account_id", { length: 255 }).notNull(),
  createdAt: createdAt(),
}, (table) => [
  uniqueIndex("oauth_provider_account_uq").on(table.provider, table.providerAccountId),
  index("oauth_accounts_user_idx").on(table.userId),
]);

export const emailVerificationTokens = pgTable("email_verification_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (table) => [index("email_verification_user_idx").on(table.userId)]);

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (table) => [index("password_reset_user_idx").on(table.userId)]);

export const games = pgTable("games", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: varchar("slug", { length: 80 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description").notNull().default(""),
  status: varchar("status", { length: 24 }).notNull().default("active"),
  category: varchar("category", { length: 50 }).notNull().default("arcade"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const gamePermissions = pgTable("game_permissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
  permissionKey: varchar("permission_key", { length: 100 }).notNull(),
  createdAt: createdAt(),
}, (table) => [uniqueIndex("game_permissions_game_key_uq").on(table.gameId, table.permissionKey)]);

export const gameConfigs = pgTable("game_configs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
  config: jsonb("config").notNull().default({}),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [uniqueIndex("game_configs_user_game_uq").on(table.userId, table.gameId)]);

export const liveAccounts = pgTable("live_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: varchar("provider", { length: 60 }).notNull(),
  providerUserId: varchar("provider_user_id", { length: 255 }).notNull(),
  handle: varchar("handle", { length: 120 }),
  status: varchar("status", { length: 24 }).notNull().default("pending"),
  metadata: jsonb("metadata").notNull().default({}),
  connectedAt: timestamp("connected_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [uniqueIndex("live_accounts_provider_id_uq").on(table.provider, table.providerUserId), index("live_accounts_user_idx").on(table.userId)]);

export const liveSessions = pgTable("live_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  gameId: uuid("game_id").notNull().references(() => games.id),
  liveAccountId: uuid("live_account_id").references(() => liveAccounts.id, { onDelete: "set null" }),
  status: varchar("status", { length: 24 }).notNull().default("created"),
  viewerCount: integer("viewer_count"),
  settings: jsonb("settings").notNull().default({}),
  startedAt: timestamp("started_at", { withTimezone: true }),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("live_sessions_user_status_idx").on(table.userId, table.status)]);

export const integrations = pgTable("integrations", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: varchar("provider", { length: 80 }).notNull().unique(),
  status: varchar("status", { length: 24 }).notNull().default("disabled"),
  config: jsonb("config").notNull().default({}),
  secretReference: varchar("secret_reference", { length: 160 }),
  lastConnectedAt: timestamp("last_connected_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const giftMappings = pgTable("gift_mappings", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
  provider: varchar("provider", { length: 60 }).notNull(),
  giftKey: varchar("gift_key", { length: 120 }).notNull(),
  action: jsonb("action").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [uniqueIndex("gift_mapping_user_game_provider_gift_uq").on(table.userId, table.gameId, table.provider, table.giftKey), index("gift_mapping_user_idx").on(table.userId)]);

export const liveEvents = pgTable("live_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: varchar("provider", { length: 60 }).notNull(),
  providerEventId: varchar("provider_event_id", { length: 255 }).notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  liveSessionId: uuid("live_session_id").references(() => liveSessions.id, { onDelete: "set null" }),
  eventType: varchar("event_type", { length: 60 }).notNull(),
  payload: jsonb("payload").notNull().default({}),
  processStatus: varchar("process_status", { length: 24 }).notNull().default("received"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, (table) => [uniqueIndex("live_events_provider_event_uq").on(table.provider, table.providerEventId), index("live_events_user_received_idx").on(table.userId, table.receivedAt)]);

export const eventLogs = pgTable("event_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  liveEventId: uuid("live_event_id").references(() => liveEvents.id, { onDelete: "set null" }),
  source: varchar("source", { length: 60 }).notNull(),
  kind: varchar("kind", { length: 60 }).notNull(),
  message: text("message").notNull(),
  severity: varchar("severity", { length: 20 }).notNull().default("info"),
  details: jsonb("details").notNull().default({}),
  createdAt: createdAt(),
}, (table) => [index("event_logs_user_created_idx").on(table.userId, table.createdAt)]);

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 160 }).notNull(),
  message: text("message").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (table) => [index("notifications_user_created_idx").on(table.userId, table.createdAt)]);

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  action: varchar("action", { length: 120 }).notNull(),
  targetType: varchar("target_type", { length: 80 }),
  targetId: varchar("target_id", { length: 255 }),
  metadata: jsonb("metadata").notNull().default({}),
  ipHash: varchar("ip_hash", { length: 64 }),
  createdAt: createdAt(),
}, (table) => [index("audit_logs_actor_created_idx").on(table.actorUserId, table.createdAt), index("audit_logs_action_idx").on(table.action)]);

export const privacyRequests = pgTable("privacy_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  requestType: varchar("request_type", { length: 40 }).notNull(),
  status: varchar("status", { length: 24 }).notNull().default("open"),
  notes: text("notes"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("privacy_requests_user_status_idx").on(table.userId, table.status)]);

export const cookiePreferences = pgTable("cookie_preferences", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  anonymousId: varchar("anonymous_id", { length: 80 }),
  necessary: boolean("necessary").notNull().default(true),
  analytics: boolean("analytics").notNull().default(false),
  marketing: boolean("marketing").notNull().default(false),
  functional: boolean("functional").notNull().default(false),
  policyVersion: varchar("policy_version", { length: 24 }).notNull().default("2026-01"),
  updatedAt: updatedAt(),
}, (table) => [uniqueIndex("cookie_preferences_user_uq").on(table.userId), index("cookie_preferences_anon_idx").on(table.anonymousId)]);

export const legalDocuments = pgTable("legal_documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: varchar("slug", { length: 100 }).notNull().unique(),
  title: varchar("title", { length: 180 }).notNull(),
  body: text("body").notNull().default(""),
  version: varchar("version", { length: 24 }).notNull().default("1.0"),
  status: varchar("status", { length: 24 }).notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const userLegalAcceptances = pgTable("user_legal_acceptances", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  documentSlug: varchar("document_slug", { length: 100 }).notNull(),
  version: varchar("version", { length: 24 }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("user_legal_acceptance_version_uq").on(table.userId, table.documentSlug, table.version)]);

export const legalChecklists = pgTable("legal_checklists", {
  id: uuid("id").defaultRandom().primaryKey(),
  itemKey: varchar("item_key", { length: 100 }).notNull().unique(),
  category: varchar("category", { length: 120 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description").notNull(),
  status: varchar("status", { length: 24 }).notNull().default("not_checked"),
  checkedBy: uuid("checked_by").references(() => users.id, { onDelete: "set null" }),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  notes: text("notes"),
  evidence: jsonb("evidence").notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("legal_checklists_category_status_idx").on(table.category, table.status)]);

export const securityChecklists = pgTable("security_checklists", {
  id: uuid("id").defaultRandom().primaryKey(),
  itemKey: varchar("item_key", { length: 100 }).notNull().unique(),
  category: varchar("category", { length: 120 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  description: text("description").notNull(),
  severity: varchar("severity", { length: 20 }).notNull().default("medium"),
  verification: text("verification").notNull(),
  status: varchar("status", { length: 24 }).notNull().default("not_checked"),
  checkedBy: uuid("checked_by").references(() => users.id, { onDelete: "set null" }),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
  result: text("result"),
  evidence: jsonb("evidence").notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("security_checklists_category_status_idx").on(table.category, table.status)]);

export const systemSettings = pgTable("system_settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  key: varchar("key", { length: 120 }).notNull().unique(),
  value: jsonb("value").notNull().default({}),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
