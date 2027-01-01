// Generated from live Supabase OpenAPI schema + pending versioned migrations (001..015).
// Regenerate anytime with: npm run db:types (or npx supabase gen types typescript --project-id <ref> > types/supabase.ts)

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      account_deletion_requests: {
        Row: {
          id: string;
          user_id: string;
          reason: string | null;
          status: string;
          requested_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          reason?: string | null;
          status?: string;
          requested_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          reason?: string | null;
          status?: string;
          requested_at?: string;
        };
      };
      addresses: {
        Row: {
          id: string;
          user_id: string;
          label: string | null;
          first_name: string;
          last_name: string;
          address_line1: string;
          address_line2: string | null;
          city: string;
          state: string;
          postal_code: string;
          country: string;
          phone: string | null;
          is_default: boolean | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          label?: string | null;
          first_name: string;
          last_name: string;
          address_line1: string;
          address_line2?: string | null;
          city: string;
          state: string;
          postal_code: string;
          country?: string;
          phone?: string | null;
          is_default?: boolean | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          label?: string | null;
          first_name?: string;
          last_name?: string;
          address_line1?: string;
          address_line2?: string | null;
          city?: string;
          state?: string;
          postal_code?: string;
          country?: string;
          phone?: string | null;
          is_default?: boolean | null;
          created_at?: string | null;
        };
      };
      admin_audit_logs: {
        Row: {
          id: string;
          actor_user_id: string | null;
          actor_email: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_user_id?: string | null;
          actor_email?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          details: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_user_id?: string | null;
          actor_email?: string | null;
          action?: string;
          entity_type?: string;
          entity_id?: string | null;
          details?: Json;
          created_at?: string;
        };
      };
      admin_users: {
        Row: {
          id: string;
          username: string;
          password_hash: string;
          full_name: string | null;
          email: string | null;
          role: string | null;
          is_active: boolean | null;
          last_login: string | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          username: string;
          password_hash: string;
          full_name?: string | null;
          email?: string | null;
          role?: string | null;
          is_active?: boolean | null;
          last_login?: string | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          username?: string;
          password_hash?: string;
          full_name?: string | null;
          email?: string | null;
          role?: string | null;
          is_active?: boolean | null;
          last_login?: string | null;
          created_at?: string | null;
        };
      };
      auth_attempt_limits: {
        Row: {
          key_hash: string;
          window_started_at: string;
          attempt_count: number;
          failure_count: number;
        };
        Insert: {
          key_hash: string;
          window_started_at: string;
          attempt_count: number;
          failure_count?: number;
        };
        Update: {
          key_hash?: string;
          window_started_at?: string;
          attempt_count?: number;
          failure_count?: number;
        };
      };
      cart_items: {
        Row: {
          id: string;
          user_id: string | null;
          product_id: string | null;
          variant_id: string;
          quantity: number;
          created_at: string | null;
          updated_at: string | null;
          cart_id: string | null;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          product_id?: string | null;
          variant_id: string;
          quantity?: number;
          created_at?: string | null;
          updated_at?: string | null;
          cart_id?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          product_id?: string | null;
          variant_id?: string;
          quantity?: number;
          created_at?: string | null;
          updated_at?: string | null;
          cart_id?: string | null;
        };
      };
      carts: {
        Row: {
          id: string;
          user_id: string | null;
          session_token_hash: string | null;
          status: string;
          expires_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          session_token_hash?: string | null;
          status?: string;
          expires_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string | null;
          session_token_hash?: string | null;
          status?: string;
          expires_at?: string;
          created_at?: string;
          updated_at?: string;
        };
      };
      categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          image_url: string | null;
          parent_id: string | null;
          sort_order: number | null;
          is_active: boolean | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          image_url?: string | null;
          parent_id?: string | null;
          sort_order?: number | null;
          is_active?: boolean | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          image_url?: string | null;
          parent_id?: string | null;
          sort_order?: number | null;
          is_active?: boolean | null;
          created_at?: string | null;
        };
      };
      contact_messages: {
        Row: {
          id: string;
          name: string;
          email: string;
          subject: string | null;
          message: string;
          is_read: boolean | null;
          created_at: string | null;
          phone: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          email: string;
          subject?: string | null;
          message: string;
          is_read?: boolean | null;
          created_at?: string | null;
          phone?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          email?: string;
          subject?: string | null;
          message?: string;
          is_read?: boolean | null;
          created_at?: string | null;
          phone?: string | null;
        };
      };
      coupons: {
        Row: {
          id: string;
          code: string;
          type: string;
          value: number;
          min_order: number | null;
          max_uses: number | null;
          used_count: number | null;
          is_active: boolean | null;
          expires_at: string | null;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          code: string;
          type: string;
          value: number;
          min_order?: number | null;
          max_uses?: number | null;
          used_count?: number | null;
          is_active?: boolean | null;
          expires_at?: string | null;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          code?: string;
          type?: string;
          value?: number;
          min_order?: number | null;
          max_uses?: number | null;
          used_count?: number | null;
          is_active?: boolean | null;
          expires_at?: string | null;
          created_at?: string | null;
        };
      };
      form_rate_limits: {
        Row: {
          key_hash: string;
          window_started_at: string;
          attempt_count: number;
        };
        Insert: {
          key_hash: string;
          window_started_at: string;
          attempt_count: number;
        };
        Update: {
          key_hash?: string;
          window_started_at?: string;
          attempt_count?: number;
        };
      };
      inventory_movements: {
        Row: {
          id: string;
          variant_id: string;
          delta: number;
          reason: string;
          reference: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          variant_id: string;
          delta: number;
          reason: string;
          reference?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          variant_id?: string;
          delta?: number;
          reason?: string;
          reference?: string | null;
          created_at?: string;
        };
      };
      newsletter_subscribers: {
        Row: {
          id: string;
          email: string;
          is_active: boolean | null;
          subscribed_at: string | null;
          status: string;
          consent_given: boolean;
          consent_text: string | null;
          consented_at: string | null;
          confirmed_at: string | null;
          unsubscribed_at: string | null;
          confirm_token: string | null;
          confirm_expires_at: string | null;
          unsubscribe_token: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          is_active?: boolean | null;
          subscribed_at?: string | null;
          status?: string;
          consent_given?: boolean;
          consent_text?: string | null;
          consented_at?: string | null;
          confirmed_at?: string | null;
          unsubscribed_at?: string | null;
          confirm_token?: string | null;
          confirm_expires_at?: string | null;
          unsubscribe_token: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          is_active?: boolean | null;
          subscribed_at?: string | null;
          status?: string;
          consent_given?: boolean;
          consent_text?: string | null;
          consented_at?: string | null;
          confirmed_at?: string | null;
          unsubscribed_at?: string | null;
          confirm_token?: string | null;
          confirm_expires_at?: string | null;
          unsubscribe_token?: string;
          updated_at?: string;
        };
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: string | null;
          variant_id: string | null;
          product_name: string;
          product_image: string | null;
          sku: string | null;
          size: string | null;
          color: string | null;
          price: number;
          quantity: number;
          subtotal: number | null;
        };
        Insert: {
          id?: string;
          order_id: string;
          product_id?: string | null;
          variant_id?: string | null;
          product_name: string;
          product_image?: string | null;
          sku?: string | null;
          size?: string | null;
          color?: string | null;
          price: number;
          quantity: number;
          subtotal?: number | null;
        };
        Update: {
          id?: string;
          order_id?: string;
          product_id?: string | null;
          variant_id?: string | null;
          product_name?: string;
          product_image?: string | null;
          sku?: string | null;
          size?: string | null;
          color?: string | null;
          price?: number;
          quantity?: number;
          subtotal?: number | null;
        };
      };
      order_status_history: {
        Row: {
          id: string;
          order_id: string;
          from_status: string | null;
          to_status: string;
          changed_by: string | null;
          reason: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          from_status?: string | null;
          to_status: string;
          changed_by?: string | null;
          reason?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          from_status?: string | null;
          to_status?: string;
          changed_by?: string | null;
          reason?: string | null;
          created_at?: string;
        };
      };
      order_submission_limits: {
        Row: {
          ip_hash: string;
          window_started_at: string;
          request_count: number;
        };
        Insert: {
          ip_hash: string;
          window_started_at: string;
          request_count: number;
        };
        Update: {
          ip_hash?: string;
          window_started_at?: string;
          request_count?: number;
        };
      };
      orders: {
        Row: {
          id: string;
          order_number: string;
          user_id: string | null;
          status: string;
          payment_status: string;
          subtotal: number;
          shipping: number;
          tax: number;
          discount: number | null;
          total: number;
          currency: string | null;
          shipping_address: Json;
          stripe_payment_intent_id: string | null;
          stripe_session_id: string | null;
          coupon_code: string | null;
          notes: string | null;
          created_at: string | null;
          updated_at: string | null;
          payment_method: string | null;
          safepay_tracker_id: string | null;
          order_token: string;
          idempotency_key: string | null;
          cod_fee: number;
          shipping_rule_id: string | null;
        };
        Insert: {
          id?: string;
          order_number: string;
          user_id?: string | null;
          status?: string;
          payment_status?: string;
          subtotal: number;
          shipping?: number;
          tax?: number;
          discount?: number | null;
          total: number;
          currency?: string | null;
          shipping_address: Json;
          stripe_payment_intent_id?: string | null;
          stripe_session_id?: string | null;
          coupon_code?: string | null;
          notes?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
          payment_method?: string | null;
          safepay_tracker_id?: string | null;
          order_token: string;
          idempotency_key?: string | null;
          cod_fee?: number;
          shipping_rule_id?: string | null;
        };
        Update: {
          id?: string;
          order_number?: string;
          user_id?: string | null;
          status?: string;
          payment_status?: string;
          subtotal?: number;
          shipping?: number;
          tax?: number;
          discount?: number | null;
          total?: number;
          currency?: string | null;
          shipping_address?: Json;
          stripe_payment_intent_id?: string | null;
          stripe_session_id?: string | null;
          coupon_code?: string | null;
          notes?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
          payment_method?: string | null;
          safepay_tracker_id?: string | null;
          order_token?: string;
          idempotency_key?: string | null;
          cod_fee?: number;
          shipping_rule_id?: string | null;
        };
      };
      product_images: {
        Row: {
          id: string;
          product_id: string;
          url: string;
          alt: string | null;
          position: number | null;
          created_at: string | null;
          path: string | null;
          width: number | null;
          height: number | null;
          is_primary: boolean;
          blur_data_url: string | null;
        };
        Insert: {
          id?: string;
          product_id: string;
          url: string;
          alt?: string | null;
          position?: number | null;
          created_at?: string | null;
          path?: string | null;
          width?: number | null;
          height?: number | null;
          is_primary?: boolean;
          blur_data_url?: string | null;
        };
        Update: {
          id?: string;
          product_id?: string;
          url?: string;
          alt?: string | null;
          position?: number | null;
          created_at?: string | null;
          path?: string | null;
          width?: number | null;
          height?: number | null;
          is_primary?: boolean;
          blur_data_url?: string | null;
        };
      };
      product_reviews: {
        Row: {
          id: string;
          product_id: string;
          user_id: string;
          rating: number;
          title: string | null;
          body: string | null;
          is_verified: boolean | null;
          is_approved: boolean | null;
          created_at: string | null;
          order_item_id: string | null;
          status: string;
          verified_purchase: boolean;
          helpful_count: number;
        };
        Insert: {
          id?: string;
          product_id: string;
          user_id: string;
          rating: number;
          title?: string | null;
          body?: string | null;
          is_verified?: boolean | null;
          is_approved?: boolean | null;
          created_at?: string | null;
          order_item_id?: string | null;
          status?: string;
          verified_purchase?: boolean;
          helpful_count?: number;
        };
        Update: {
          id?: string;
          product_id?: string;
          user_id?: string;
          rating?: number;
          title?: string | null;
          body?: string | null;
          is_verified?: boolean | null;
          is_approved?: boolean | null;
          created_at?: string | null;
          order_item_id?: string | null;
          status?: string;
          verified_purchase?: boolean;
          helpful_count?: number;
        };
      };
      product_variants: {
        Row: {
          id: string;
          product_id: string;
          sku: string;
          size: string | null;
          color: string | null;
          color_hex: string | null;
          price: number;
          compare_price: number | null;
          inventory_count: number | null;
          is_available: boolean | null;
          weight_grams: number | null;
          created_at: string | null;
          updated_at: string | null;
          compare_at_price: number | null;
          stock_quantity: number;
          reserved_quantity: number;
          low_stock_threshold: number;
        };
        Insert: {
          id?: string;
          product_id: string;
          sku: string;
          size?: string | null;
          color?: string | null;
          color_hex?: string | null;
          price: number;
          compare_price?: number | null;
          inventory_count?: number | null;
          is_available?: boolean | null;
          weight_grams?: number | null;
          created_at?: string | null;
          updated_at?: string | null;
          compare_at_price?: number | null;
          stock_quantity?: number;
          reserved_quantity?: number;
          low_stock_threshold?: number;
        };
        Update: {
          id?: string;
          product_id?: string;
          sku?: string;
          size?: string | null;
          color?: string | null;
          color_hex?: string | null;
          price?: number;
          compare_price?: number | null;
          inventory_count?: number | null;
          is_available?: boolean | null;
          weight_grams?: number | null;
          created_at?: string | null;
          updated_at?: string | null;
          compare_at_price?: number | null;
          stock_quantity?: number;
          reserved_quantity?: number;
          low_stock_threshold?: number;
        };
      };
      products: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          short_desc: string | null;
          brand: string;
          category_id: string | null;
          category: string | null;
          base_price: number;
          compare_price: number | null;
          is_active: boolean | null;
          is_featured: boolean | null;
          tags: string[] | null;
          rating: number | null;
          reviews_count: number | null;
          meta_title: string | null;
          meta_description: string | null;
          created_at: string | null;
          updated_at: string | null;
          benefits: string[];
          ingredients: string | null;
          how_to_use: string | null;
          skin_types: string[];
          volume: string | null;
          ph: string | null;
          shelf_life: string | null;
          certifications: string[];
          warnings: string | null;
          compare_at_price: number | null;
          search_tsv: string | null;
          rating_avg: number;
          rating_count: number;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          short_desc?: string | null;
          brand: string;
          category_id?: string | null;
          category?: string | null;
          base_price: number;
          compare_price?: number | null;
          is_active?: boolean | null;
          is_featured?: boolean | null;
          tags?: string[] | null;
          rating?: number | null;
          reviews_count?: number | null;
          meta_title?: string | null;
          meta_description?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
          benefits: string[];
          ingredients?: string | null;
          how_to_use?: string | null;
          skin_types: string[];
          volume?: string | null;
          ph?: string | null;
          shelf_life?: string | null;
          certifications: string[];
          warnings?: string | null;
          compare_at_price?: number | null;
          search_tsv?: string | null;
          rating_avg?: number;
          rating_count?: number;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          short_desc?: string | null;
          brand?: string;
          category_id?: string | null;
          category?: string | null;
          base_price?: number;
          compare_price?: number | null;
          is_active?: boolean | null;
          is_featured?: boolean | null;
          tags?: string[] | null;
          rating?: number | null;
          reviews_count?: number | null;
          meta_title?: string | null;
          meta_description?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
          benefits?: string[];
          ingredients?: string | null;
          how_to_use?: string | null;
          skin_types?: string[];
          volume?: string | null;
          ph?: string | null;
          shelf_life?: string | null;
          certifications?: string[];
          warnings?: string | null;
          compare_at_price?: number | null;
          search_tsv?: string | null;
          rating_avg?: number;
          rating_count?: number;
        };
      };
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string | null;
          avatar_url: string | null;
          phone: string | null;
          created_at: string | null;
          updated_at: string | null;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          avatar_url?: string | null;
          phone?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string | null;
          avatar_url?: string | null;
          phone?: string | null;
          created_at?: string | null;
          updated_at?: string | null;
        };
      };
      review_rate_limits: {
        Row: {
          key_hash: string;
          window_started_at: string;
          request_count: number;
        };
        Insert: {
          key_hash: string;
          window_started_at: string;
          request_count: number;
        };
        Update: {
          key_hash?: string;
          window_started_at?: string;
          request_count?: number;
        };
      };
      search_analytics: {
        Row: {
          id: string;
          query_text: string;
          normalized_query: string;
          result_count: number;
          source: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          query_text: string;
          normalized_query: string;
          result_count: number;
          source?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          query_text?: string;
          normalized_query?: string;
          result_count?: number;
          source?: string;
          created_at?: string;
        };
      };
      search_rate_limits: {
        Row: {
          ip_hash: string;
          window_started_at: string;
          request_count: number;
        };
        Insert: {
          ip_hash: string;
          window_started_at: string;
          request_count: number;
        };
        Update: {
          ip_hash?: string;
          window_started_at?: string;
          request_count?: number;
        };
      };
      shipping_rules: {
        Row: {
          id: string;
          name: string;
          city: string | null;
          free_over_pkr: number;
          flat_rate_pkr: number;
          cod_fee_pkr: number;
          estimated_days: string | null;
          is_active: boolean;
          priority: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          city?: string | null;
          free_over_pkr?: number;
          flat_rate_pkr?: number;
          cod_fee_pkr?: number;
          estimated_days?: string | null;
          is_active?: boolean;
          priority?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          city?: string | null;
          free_over_pkr?: number;
          flat_rate_pkr?: number;
          cod_fee_pkr?: number;
          estimated_days?: string | null;
          is_active?: boolean;
          priority?: number;
          created_at?: string;
          updated_at?: string;
        };
      };
      store_settings: {
        Row: {
          key: string;
          value_bool: boolean;
          updated_at: string;
        };
        Insert: {
          key: string;
          value_bool?: boolean;
          updated_at?: string;
        };
        Update: {
          key?: string;
          value_bool?: boolean;
          updated_at?: string;
        };
      };
      wishlists: {
        Row: {
          id: string;
          user_id: string;
          product_id: string;
          created_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          product_id: string;
          created_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          product_id?: string;
          created_at?: string | null;
        };
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: { Args: Record<string, never>; Returns: boolean };
      reviews_require_purchase: { Args: Record<string, never>; Returns: boolean };
      expire_stale_carts: { Args: Record<string, never>; Returns: number };
      search_products: { Args: { q: string; limit?: number; offset?: number }; Returns: Json[] };
      consume_order_inventory: { Args: { p_items: Json; p_reference?: string | null }; Returns: Json };
      restore_order_inventory: { Args: { p_items: Json; p_reason?: string; p_reference?: string | null }; Returns: undefined };
      create_order: { Args: { p_user_id: string | null; p_guest_token_hash: string | null; p_shipping_address: Json; p_items: Json; p_payment_method: string; p_coupon_code?: string | null; p_notes?: string | null; p_idempotency_key?: string | null; p_tracker_id?: string | null }; Returns: Json };
      cancel_order: { Args: { p_order_id: string; p_actor_id?: string | null; p_reason?: string | null }; Returns: Json };
      consume_form_rate_limit: { Args: { p_key_hash: string; p_window_seconds?: number; p_max_attempts?: number }; Returns: boolean };
      consume_order_submission_limit: { Args: { p_ip_hash: string; p_window_seconds: number; p_max_requests: number }; Returns: boolean };
      consume_review_submission_limit: { Args: { p_key_hash: string; p_window_seconds?: number; p_max_requests?: number }; Returns: boolean };
      consume_search_rate_limit: { Args: { p_ip_hash: string; p_window_seconds: number; p_max_requests: number }; Returns: boolean };
    };
    Enums: Record<string, never>;
  };
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];

export type AccountDeletionRequestsRow = Tables<'account_deletion_requests'>;
export type AddressesRow = Tables<'addresses'>;
export type AdminAuditLogsRow = Tables<'admin_audit_logs'>;
export type AdminUsersRow = Tables<'admin_users'>;
export type AuthAttemptLimitsRow = Tables<'auth_attempt_limits'>;
export type CartItemsRow = Tables<'cart_items'>;
export type CartsRow = Tables<'carts'>;
export type CategoriesRow = Tables<'categories'>;
export type ContactMessagesRow = Tables<'contact_messages'>;
export type CouponsRow = Tables<'coupons'>;
export type FormRateLimitsRow = Tables<'form_rate_limits'>;
export type InventoryMovementsRow = Tables<'inventory_movements'>;
export type NewsletterSubscribersRow = Tables<'newsletter_subscribers'>;
export type OrderItemsRow = Tables<'order_items'>;
export type OrderStatusHistoryRow = Tables<'order_status_history'>;
export type OrderSubmissionLimitsRow = Tables<'order_submission_limits'>;
export type OrdersRow = Tables<'orders'>;
export type ProductImagesRow = Tables<'product_images'>;
export type ProductReviewsRow = Tables<'product_reviews'>;
export type ProductVariantsRow = Tables<'product_variants'>;
export type ProductsRow = Tables<'products'>;
export type ProfilesRow = Tables<'profiles'>;
export type ReviewRateLimitsRow = Tables<'review_rate_limits'>;
export type SearchAnalyticsRow = Tables<'search_analytics'>;
export type SearchRateLimitsRow = Tables<'search_rate_limits'>;
export type ShippingRulesRow = Tables<'shipping_rules'>;
export type StoreSettingsRow = Tables<'store_settings'>;
export type WishlistsRow = Tables<'wishlists'>;
