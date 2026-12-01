-- V29__add_filter_subscription_send_hour.sql
ALTER TABLE filter_subscriptions
    ADD COLUMN IF NOT EXISTS send_hour INTEGER NOT NULL DEFAULT 8;
