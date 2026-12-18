
\restrict sLpOaaWBcEuBydd1OlElfw3UVTOlBchRQA0TjH4WKc0FioemaTQJWqkcNgbgfQY

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

CREATE SCHEMA tiger;

CREATE SCHEMA tiger_data;

CREATE SCHEMA topology;

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;

SET default_tablespace = '';

SET default_table_access_method = heap;

CREATE TABLE public.achievement (
    id text NOT NULL,
    name text NOT NULL,
    flavour_text text NOT NULL,
    flavour_source text,
    image_key text,
    display_order integer NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    description text NOT NULL,
    group_name text NOT NULL
);

CREATE TABLE public.buried_player (
    player_id integer NOT NULL,
    year integer NOT NULL,
    cards jsonb NOT NULL,
    generated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    dm_sent_at timestamp without time zone,
    dm_failed_at timestamp without time zone,
    CONSTRAINT buried_player_cards_check CHECK ((jsonb_typeof(cards) = 'array'::text))
);

CREATE TABLE public.buried_year (
    year integer NOT NULL,
    cutoff_date date NOT NULL,
    card_back_image_key text,
    published_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    dm_interval_minutes integer,
    dm_next_at timestamp without time zone,
    CONSTRAINT buried_year_dm_interval_minutes_check CHECK ((dm_interval_minutes >= 1))
);

CREATE TABLE public.discord_user (
    discord_user_id text NOT NULL,
    discord_display_name text,
    discord_nickname text,
    discord_avatar_url text,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    discord_username text,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, ((((COALESCE(discord_username, ''::text) || ' '::text) || COALESCE(discord_display_name, ''::text)) || ' '::text) || COALESCE(discord_nickname, ''::text)))) STORED
);

CREATE TABLE public.faction (
    id integer NOT NULL,
    name text NOT NULL,
    hex_code text NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    longshanks_html_name text NOT NULL,
    name_code text NOT NULL,
    emoji text,
    short_name character(3) NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.faction_snapshot (
    id integer NOT NULL,
    batch_id integer NOT NULL,
    faction_code text,
    rank integer NOT NULL,
    total_points integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    declarations integer DEFAULT 0 NOT NULL,
    points_per_declaration double precision,
    declaration_rate double precision NOT NULL,
    rank_change integer
);

CREATE TABLE public.faction_snapshot_batch (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.feature_flag (
    flag text NOT NULL,
    is_enabled boolean DEFAULT false NOT NULL
);

CREATE TABLE public.flyway_schema_history (
    installed_rank integer NOT NULL,
    version character varying(50),
    description character varying(200) NOT NULL,
    type character varying(20) NOT NULL,
    script character varying(1000) NOT NULL,
    checksum integer,
    installed_by character varying(100) NOT NULL,
    installed_on timestamp without time zone DEFAULT now() NOT NULL,
    execution_time integer NOT NULL,
    success boolean NOT NULL
);

CREATE TABLE public.identity_provider (
    id text NOT NULL,
    name text NOT NULL
);

CREATE TABLE public.image (
    key text NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    original_ext text
);

CREATE TABLE public.masters_invitation (
    year integer NOT NULL,
    player_id integer NOT NULL,
    accepted boolean DEFAULT false NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE public.membership (
    id integer NOT NULL,
    player_id integer,
    team_id integer,
    join_date date DEFAULT CURRENT_DATE,
    left_date date,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    is_captain boolean DEFAULT false NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.page (
    id integer NOT NULL,
    url text NOT NULL,
    visible boolean DEFAULT true NOT NULL,
    nav_order integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.page_version (
    id integer NOT NULL,
    page_id integer NOT NULL,
    version integer NOT NULL,
    url text NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    content jsonb NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by text,
    CONSTRAINT page_version_title_check CHECK ((length(title) > 0)),
    CONSTRAINT page_version_url_check CHECK ((url ~ '^(/[a-z0-9]+(-[a-z0-9]+)*)+$'::text)),
    CONSTRAINT page_version_version_check CHECK ((version > 0))
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.painting_category (
    id integer NOT NULL,
    tourney_id integer NOT NULL,
    name character varying(255) NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.painting_challenge (
    year integer NOT NULL,
    player_id integer NOT NULL,
    pledge_ss integer NOT NULL,
    painted_ss integer DEFAULT 0 NOT NULL,
    updated_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT painting_challenge_painted_ss_check CHECK ((painted_ss >= 0)),
    CONSTRAINT painting_challenge_pledge_ss_check CHECK ((pledge_ss = ANY (ARRAY[1, 6, 11, 16, 21])))
);

CREATE TABLE public.painting_winner (
    id integer NOT NULL,
    "position" integer NOT NULL,
    model text,
    category_id integer,
    player_identity_id integer NOT NULL,
    image_key text,
    description text,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, ((COALESCE(model, ''::text) || ' '::text) || COALESCE(description, ''::text)))) STORED,
    CONSTRAINT painting_winner_position_check CHECK (("position" > 0))
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.pipeline_job_step (
    id integer NOT NULL,
    run_id text NOT NULL,
    step_key text NOT NULL,
    trigger text NOT NULL,
    status text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    error text,
    started_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    finished_at timestamp without time zone
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.player (
    id integer NOT NULL,
    discord_id text,
    name text NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    longshanks_name text,
    short_name text,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, ((COALESCE(name, ''::text) || ' '::text) || COALESCE(short_name, ''::text)))) STORED
);

CREATE TABLE public.player_achievement (
    player_id integer NOT NULL,
    achievement_id text NOT NULL,
    tourney_id integer,
    achieved_on date NOT NULL,
    awarded_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    discord_message_id text
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.player_identity (
    id integer NOT NULL,
    player_id integer,
    external_id text NOT NULL,
    identity_provider_id text NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    provider_name text NOT NULL,
    is_ignored boolean DEFAULT false NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.ranking_snapshot (
    batch_id integer NOT NULL,
    player_id integer NOT NULL,
    rank integer NOT NULL,
    total_points double precision NOT NULL,
    rank_change integer,
    new_player boolean DEFAULT false NOT NULL
);

CREATE TABLE public.ranking_snapshot_batch (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    type_code text NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.ranking_snapshot_event (
    batch_id integer NOT NULL,
    player_id integer NOT NULL,
    tourney_id integer NOT NULL
);

CREATE TABLE public.ranking_snapshot_type (
    code text NOT NULL,
    description text,
    generate boolean DEFAULT true,
    display boolean DEFAULT true,
    name text NOT NULL,
    display_order integer,
    hex_code text,
    discord_channel_id text
);

CREATE TABLE public.ranking_subscription (
    discord_user_id text NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    last_notified_at timestamp without time zone
);

CREATE TABLE public.region (
    id integer NOT NULL,
    postcodes_api_name text NOT NULL,
    geojson_name text NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.region_snapshot (
    id integer NOT NULL,
    batch_id integer NOT NULL,
    region_id integer NOT NULL,
    event_count integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.region_snapshot_batch (
    id integer NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.result (
    id integer NOT NULL,
    tourney_id integer,
    place integer,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    points double precision NOT NULL,
    faction_code text NOT NULL,
    rounds_played integer NOT NULL,
    player_identity_id integer NOT NULL,
    CONSTRAINT result_place_check CHECK ((place > 0))
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.team (
    id integer NOT NULL,
    name text NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    description text,
    venue_id integer,
    brand_colour text,
    image_key text,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, COALESCE(name, ''::text))) STORED
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.team_ranking_snapshot (
    batch_id integer NOT NULL,
    team_id integer NOT NULL,
    rank integer NOT NULL,
    total_points double precision NOT NULL,
    rank_change integer,
    new_team boolean DEFAULT false NOT NULL,
    player_count integer,
    event_count integer
);

CREATE TABLE public.team_ranking_snapshot_batch (
    id integer NOT NULL,
    type_code text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.tier (
    code text NOT NULL,
    name text,
    description text
);

CREATE TABLE public.tourney (
    id integer NOT NULL,
    name text NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    venue text,
    date date NOT NULL,
    longshanks_id text,
    submitted boolean DEFAULT false,
    number_of_players integer NOT NULL,
    is_submitted boolean DEFAULT false NOT NULL,
    discord_post_id text,
    venue_id integer,
    tier_code text DEFAULT 'EVENT'::text,
    rounds integer DEFAULT 3 NOT NULL,
    days integer DEFAULT 1 NOT NULL,
    bot_id text,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, ((COALESCE(name, ''::text) || ' '::text) || COALESCE(venue, ''::text)))) STORED
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.tourney_organiser (
    tourney_id integer NOT NULL,
    discord_user_id text NOT NULL
);

CREATE TABLE public.tourney_photo (
    id integer NOT NULL,
    tourney_id integer NOT NULL,
    image_key text NOT NULL,
    caption text,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.upcoming_event (
    id integer NOT NULL,
    google_event_id text NOT NULL,
    name text NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    venue_id integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    location text,
    geom public.geometry(Point,4326),
    region_id integer,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, ((COALESCE(name, ''::text) || ' '::text) || COALESCE(location, ''::text)))) STORED
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

CREATE TABLE public.upcoming_event_organiser (
    upcoming_event_id integer NOT NULL,
    discord_user_id text NOT NULL
);

CREATE TABLE public.venue (
    id integer NOT NULL,
    name text,
    town text NOT NULL,
    post_code text,
    geom public.geometry(Point,4326),
    region_id integer
);

    AS integer
    NO MINVALUE
    NO MAXVALUE

ALTER TABLE ONLY public.achievement
    ADD CONSTRAINT achievement_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.buried_player
    ADD CONSTRAINT buried_player_pkey PRIMARY KEY (player_id, year);

ALTER TABLE ONLY public.buried_year
    ADD CONSTRAINT buried_year_pkey PRIMARY KEY (year);

ALTER TABLE ONLY public.discord_user
    ADD CONSTRAINT discord_user_pkey PRIMARY KEY (discord_user_id);

ALTER TABLE ONLY public.faction
    ADD CONSTRAINT faction_name_code_key UNIQUE (name_code);

ALTER TABLE ONLY public.faction
    ADD CONSTRAINT faction_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.faction
    ADD CONSTRAINT faction_short_name_key UNIQUE (short_name);

ALTER TABLE ONLY public.faction_snapshot
    ADD CONSTRAINT faction_snapshot_batch_id_faction_code_key UNIQUE (batch_id, faction_code);

ALTER TABLE ONLY public.faction_snapshot_batch
    ADD CONSTRAINT faction_snapshot_batch_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.faction_snapshot
    ADD CONSTRAINT faction_snapshot_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.feature_flag
    ADD CONSTRAINT feature_flag_pkey PRIMARY KEY (flag);

ALTER TABLE ONLY public.flyway_schema_history
    ADD CONSTRAINT flyway_schema_history_pk PRIMARY KEY (installed_rank);

ALTER TABLE ONLY public.identity_provider
    ADD CONSTRAINT identity_provider_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.image
    ADD CONSTRAINT image_pkey PRIMARY KEY (key);

ALTER TABLE ONLY public.masters_invitation
    ADD CONSTRAINT masters_invitation_pkey PRIMARY KEY (year, player_id);

ALTER TABLE ONLY public.membership
    ADD CONSTRAINT membership_no_overlapping_membership EXCLUDE USING gist (player_id WITH =, daterange(join_date, left_date) WITH &&);

ALTER TABLE ONLY public.membership
    ADD CONSTRAINT membership_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.page
    ADD CONSTRAINT page_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.page
    ADD CONSTRAINT page_url_key UNIQUE (url);

ALTER TABLE ONLY public.page_version
    ADD CONSTRAINT page_version_page_id_version_key UNIQUE (page_id, version);

ALTER TABLE ONLY public.page_version
    ADD CONSTRAINT page_version_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.painting_category
    ADD CONSTRAINT painting_category_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.painting_challenge
    ADD CONSTRAINT painting_challenge_pkey PRIMARY KEY (year, player_id);

ALTER TABLE ONLY public.painting_winner
    ADD CONSTRAINT painting_winner_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pipeline_job_step
    ADD CONSTRAINT pipeline_job_step_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.player_achievement
    ADD CONSTRAINT player_achievement_pkey PRIMARY KEY (player_id, achievement_id);

ALTER TABLE ONLY public.player_identity
    ADD CONSTRAINT player_identity_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.player
    ADD CONSTRAINT player_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ranking_snapshot_batch
    ADD CONSTRAINT ranking_snapshot_batch_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ranking_snapshot_event
    ADD CONSTRAINT ranking_snapshot_event_pkey PRIMARY KEY (batch_id, player_id, tourney_id);

ALTER TABLE ONLY public.ranking_snapshot
    ADD CONSTRAINT ranking_snapshot_pkey PRIMARY KEY (batch_id, player_id);

ALTER TABLE ONLY public.ranking_snapshot_type
    ADD CONSTRAINT ranking_snapshot_type_pkey PRIMARY KEY (code);

ALTER TABLE ONLY public.ranking_subscription
    ADD CONSTRAINT ranking_subscription_pkey PRIMARY KEY (discord_user_id);

ALTER TABLE ONLY public.region
    ADD CONSTRAINT region_geojson_name_key UNIQUE (geojson_name);

ALTER TABLE ONLY public.region
    ADD CONSTRAINT region_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.region
    ADD CONSTRAINT region_postcodes_api_name_key UNIQUE (postcodes_api_name);

ALTER TABLE ONLY public.region_snapshot
    ADD CONSTRAINT region_snapshot_batch_id_region_id_key UNIQUE (batch_id, region_id);

ALTER TABLE ONLY public.region_snapshot_batch
    ADD CONSTRAINT region_snapshot_batch_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.region_snapshot
    ADD CONSTRAINT region_snapshot_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.result
    ADD CONSTRAINT result_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.team
    ADD CONSTRAINT team_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.team_ranking_snapshot_batch
    ADD CONSTRAINT team_ranking_snapshot_batch_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.team_ranking_snapshot
    ADD CONSTRAINT team_ranking_snapshot_pkey PRIMARY KEY (batch_id, team_id);

ALTER TABLE ONLY public.tier
    ADD CONSTRAINT tier_pkey PRIMARY KEY (code);

ALTER TABLE ONLY public.tourney
    ADD CONSTRAINT tourney_bot_id_key UNIQUE (bot_id);

ALTER TABLE ONLY public.tourney
    ADD CONSTRAINT tourney_discord_post_id_key UNIQUE (discord_post_id);

ALTER TABLE ONLY public.tourney
    ADD CONSTRAINT tourney_longshanks_id_key UNIQUE (longshanks_id);

ALTER TABLE ONLY public.tourney_organiser
    ADD CONSTRAINT tourney_organiser_pkey PRIMARY KEY (tourney_id, discord_user_id);

ALTER TABLE ONLY public.tourney_photo
    ADD CONSTRAINT tourney_photo_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tourney
    ADD CONSTRAINT tourney_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ranking_snapshot
    ADD CONSTRAINT unique_batch_player UNIQUE (batch_id, player_id);

ALTER TABLE ONLY public.player
    ADD CONSTRAINT unique_discord_id UNIQUE (discord_id);

ALTER TABLE ONLY public.venue
    ADD CONSTRAINT unique_venue_post_code UNIQUE (post_code);

ALTER TABLE ONLY public.upcoming_event
    ADD CONSTRAINT upcoming_event_google_event_id_key UNIQUE (google_event_id);

ALTER TABLE ONLY public.upcoming_event_organiser
    ADD CONSTRAINT upcoming_event_organiser_pkey PRIMARY KEY (upcoming_event_id, discord_user_id);

ALTER TABLE ONLY public.upcoming_event
    ADD CONSTRAINT upcoming_event_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.venue
    ADD CONSTRAINT venue_pkey PRIMARY KEY (id);

CREATE INDEX flyway_schema_history_s_idx ON public.flyway_schema_history USING btree (success);

CREATE INDEX idx_buried_player_year ON public.buried_player USING btree (year);

CREATE INDEX idx_discord_user_display_name_trgm ON public.discord_user USING gin (discord_display_name public.gin_trgm_ops);

CREATE INDEX idx_discord_user_nickname_trgm ON public.discord_user USING gin (discord_nickname public.gin_trgm_ops);

CREATE INDEX idx_discord_user_search_vector ON public.discord_user USING gin (search_vector);

CREATE INDEX idx_discord_user_username_trgm ON public.discord_user USING gin (discord_username public.gin_trgm_ops);

CREATE INDEX idx_masters_invitation_player ON public.masters_invitation USING btree (player_id);

CREATE INDEX idx_membership_player_id ON public.membership USING btree (player_id);

CREATE INDEX idx_membership_team_id ON public.membership USING btree (team_id);

CREATE INDEX idx_page_version_url ON public.page_version USING btree (url);

CREATE INDEX idx_painting_category_tourney_id ON public.painting_category USING btree (tourney_id);

CREATE INDEX idx_painting_challenge_player ON public.painting_challenge USING btree (player_id);

CREATE INDEX idx_painting_winner_category_id ON public.painting_winner USING btree (category_id);

CREATE INDEX idx_painting_winner_player_identity_id ON public.painting_winner USING btree (player_identity_id);

CREATE INDEX idx_painting_winner_search_vector ON public.painting_winner USING gin (search_vector);

CREATE INDEX idx_player_achievement_achievement_id ON public.player_achievement USING btree (achievement_id);

CREATE INDEX idx_player_achievement_tourney_id ON public.player_achievement USING btree (tourney_id);

CREATE INDEX idx_player_achievement_unannounced ON public.player_achievement USING btree (player_id) WHERE (discord_message_id IS NULL);

CREATE INDEX idx_player_identity_player_id ON public.player_identity USING btree (player_id);

CREATE INDEX idx_player_search_vector ON public.player USING gin (search_vector);

CREATE INDEX idx_ranking_snapshot_batch_type_code ON public.ranking_snapshot_batch USING btree (type_code);

CREATE INDEX idx_ranking_snapshot_event_player_id ON public.ranking_snapshot_event USING btree (player_id);

CREATE INDEX idx_ranking_snapshot_event_tourney_id ON public.ranking_snapshot_event USING btree (tourney_id);

CREATE INDEX idx_ranking_snapshot_player_id ON public.ranking_snapshot USING btree (player_id);

CREATE INDEX idx_result_faction_code ON public.result USING btree (faction_code);

CREATE INDEX idx_result_player_identity_id ON public.result USING btree (player_identity_id);

CREATE INDEX idx_result_tourney_id ON public.result USING btree (tourney_id);

CREATE INDEX idx_team_ranking_snapshot_batch_type_code ON public.team_ranking_snapshot_batch USING btree (type_code);

CREATE INDEX idx_team_search_vector ON public.team USING gin (search_vector);

CREATE INDEX idx_team_venue_id ON public.team USING btree (venue_id);

CREATE INDEX idx_tourney_organiser_discord_user_id ON public.tourney_organiser USING btree (discord_user_id);

CREATE INDEX idx_tourney_photo_tourney_id ON public.tourney_photo USING btree (tourney_id, sort_order);

CREATE INDEX idx_tourney_search_vector ON public.tourney USING gin (search_vector);

CREATE INDEX idx_tourney_venue_id ON public.tourney USING btree (venue_id);

CREATE INDEX idx_upcoming_event_search_vector ON public.upcoming_event USING gin (search_vector);

CREATE INDEX idx_venue_region_id ON public.venue USING btree (region_id);

CREATE INDEX pipeline_job_step_run_id_idx ON public.pipeline_job_step USING btree (run_id);

CREATE INDEX pipeline_job_step_started_at_idx ON public.pipeline_job_step USING btree (started_at DESC);

CREATE UNIQUE INDEX player_identity_provider_external_id_key ON public.player_identity USING btree (identity_provider_id, external_id);

CREATE UNIQUE INDEX unique_display_order_true ON public.ranking_snapshot_type USING btree (display_order) WHERE (display = true);

ALTER TABLE ONLY public.buried_player
    ADD CONSTRAINT buried_player_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.player(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.buried_player
    ADD CONSTRAINT buried_player_year_fkey FOREIGN KEY (year) REFERENCES public.buried_year(year) ON DELETE CASCADE;

ALTER TABLE ONLY public.faction_snapshot
    ADD CONSTRAINT faction_snapshot_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.faction_snapshot_batch(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.faction_snapshot
    ADD CONSTRAINT faction_snapshot_faction_code_fkey FOREIGN KEY (faction_code) REFERENCES public.faction(name_code) ON DELETE CASCADE;

ALTER TABLE ONLY public.player
    ADD CONSTRAINT fk_player_discord_id FOREIGN KEY (discord_id) REFERENCES public.discord_user(discord_user_id);

ALTER TABLE ONLY public.result
    ADD CONSTRAINT fk_result_faction_code FOREIGN KEY (faction_code) REFERENCES public.faction(name_code);

ALTER TABLE ONLY public.ranking_snapshot_batch
    ADD CONSTRAINT fk_type_code FOREIGN KEY (type_code) REFERENCES public.ranking_snapshot_type(code);

ALTER TABLE ONLY public.masters_invitation
    ADD CONSTRAINT masters_invitation_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.player(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.membership
    ADD CONSTRAINT membership_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.player(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.membership
    ADD CONSTRAINT membership_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.team(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.page_version
    ADD CONSTRAINT page_version_page_id_fkey FOREIGN KEY (page_id) REFERENCES public.page(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.painting_category
    ADD CONSTRAINT painting_category_tourney_id_fkey FOREIGN KEY (tourney_id) REFERENCES public.tourney(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.painting_challenge
    ADD CONSTRAINT painting_challenge_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.player(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.painting_winner
    ADD CONSTRAINT painting_winner_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.painting_category(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.painting_winner
    ADD CONSTRAINT painting_winner_player_identity_id_fkey FOREIGN KEY (player_identity_id) REFERENCES public.player_identity(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.player_achievement
    ADD CONSTRAINT player_achievement_achievement_id_fkey FOREIGN KEY (achievement_id) REFERENCES public.achievement(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.player_achievement
    ADD CONSTRAINT player_achievement_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.player(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.player_achievement
    ADD CONSTRAINT player_achievement_tourney_id_fkey FOREIGN KEY (tourney_id) REFERENCES public.tourney(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.player_identity
    ADD CONSTRAINT player_identity_identity_provider_id_fkey FOREIGN KEY (identity_provider_id) REFERENCES public.identity_provider(id);

ALTER TABLE ONLY public.player_identity
    ADD CONSTRAINT player_identity_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.player(id);

ALTER TABLE ONLY public.ranking_snapshot
    ADD CONSTRAINT ranking_snapshot_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.ranking_snapshot_batch(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ranking_snapshot_event
    ADD CONSTRAINT ranking_snapshot_event_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.ranking_snapshot_batch(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ranking_snapshot_event
    ADD CONSTRAINT ranking_snapshot_event_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.player(id);

ALTER TABLE ONLY public.ranking_snapshot_event
    ADD CONSTRAINT ranking_snapshot_event_tourney_id_fkey FOREIGN KEY (tourney_id) REFERENCES public.tourney(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ranking_snapshot
    ADD CONSTRAINT ranking_snapshot_player_id_fkey FOREIGN KEY (player_id) REFERENCES public.player(id);

ALTER TABLE ONLY public.region_snapshot
    ADD CONSTRAINT region_snapshot_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.region_snapshot_batch(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.region_snapshot
    ADD CONSTRAINT region_snapshot_region_id_fkey FOREIGN KEY (region_id) REFERENCES public.region(id);

ALTER TABLE ONLY public.result
    ADD CONSTRAINT result_player_identity_id_fkey FOREIGN KEY (player_identity_id) REFERENCES public.player_identity(id);

ALTER TABLE ONLY public.result
    ADD CONSTRAINT result_tourney_id_fkey FOREIGN KEY (tourney_id) REFERENCES public.tourney(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.team_ranking_snapshot
    ADD CONSTRAINT team_ranking_snapshot_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.team_ranking_snapshot_batch(id);

ALTER TABLE ONLY public.team_ranking_snapshot
    ADD CONSTRAINT team_ranking_snapshot_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.team(id);

ALTER TABLE ONLY public.team
    ADD CONSTRAINT team_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venue(id);

ALTER TABLE ONLY public.tourney_organiser
    ADD CONSTRAINT tourney_organiser_discord_user_id_fkey FOREIGN KEY (discord_user_id) REFERENCES public.discord_user(discord_user_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.tourney_organiser
    ADD CONSTRAINT tourney_organiser_tourney_id_fkey FOREIGN KEY (tourney_id) REFERENCES public.tourney(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.tourney_photo
    ADD CONSTRAINT tourney_photo_tourney_id_fkey FOREIGN KEY (tourney_id) REFERENCES public.tourney(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.tourney
    ADD CONSTRAINT tourney_tier_code_fkey FOREIGN KEY (tier_code) REFERENCES public.tier(code);

ALTER TABLE ONLY public.tourney
    ADD CONSTRAINT tourney_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venue(id);

ALTER TABLE ONLY public.upcoming_event_organiser
    ADD CONSTRAINT upcoming_event_organiser_discord_user_id_fkey FOREIGN KEY (discord_user_id) REFERENCES public.discord_user(discord_user_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.upcoming_event_organiser
    ADD CONSTRAINT upcoming_event_organiser_upcoming_event_id_fkey FOREIGN KEY (upcoming_event_id) REFERENCES public.upcoming_event(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.upcoming_event
    ADD CONSTRAINT upcoming_event_region_id_fkey FOREIGN KEY (region_id) REFERENCES public.region(id);

ALTER TABLE ONLY public.upcoming_event
    ADD CONSTRAINT upcoming_event_venue_id_fkey FOREIGN KEY (venue_id) REFERENCES public.venue(id);

ALTER TABLE ONLY public.venue
    ADD CONSTRAINT venue_region_id_fkey FOREIGN KEY (region_id) REFERENCES public.region(id);

\unrestrict sLpOaaWBcEuBydd1OlElfw3UVTOlBchRQA0TjH4WKc0FioemaTQJWqkcNgbgfQY

