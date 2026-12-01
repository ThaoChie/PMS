-- V28__add_filter_subscription_retry_count.sql
ALTER TABLE filter_subscriptions
    ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0;
