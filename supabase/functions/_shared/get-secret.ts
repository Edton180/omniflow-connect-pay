import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

/**
 * Busca um secret do sistema de forma segura
 * Primeiro tenta buscar do banco (system_secrets), se não encontrar, tenta das variáveis de ambiente
 */
export async function getSystemSecret(
  secretName: string,
  supabaseUrl?: string,
  supabaseServiceKey?: string
): Promise<string | null> {
  try {
    // Primeiro tenta buscar das variáveis de ambiente
    const envSecret = Deno.env.get(secretName);
    if (envSecret && envSecret.trim() !== "") {
      // Sanitized log - never log secret values
      console.log(`Secret ${secretName} found in env vars`);
      return envSecret;
    }

    if (!supabaseUrl || !supabaseServiceKey) {
      console.log(`Secret ${secretName} not found, no DB credentials available`);
      return null;
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const { data, error } = await supabase
      .from("system_secrets")
      .select("secret_value")
      .eq("secret_name", secretName)
      .single();

    if (error) {
      console.error(`Error fetching secret ${secretName}:`, error.message);
      return null;
    }

    if (!data || data.secret_value.trim() === "") {
      console.log(`Secret ${secretName} not configured in DB`);
      return null;
    }

    console.log(`Secret ${secretName} found in DB`);
    return data.secret_value;
  } catch (error) {
    console.error(`Error fetching secret ${secretName}:`, error instanceof Error ? error.message : 'Unknown error');
    return null;
  }
}
