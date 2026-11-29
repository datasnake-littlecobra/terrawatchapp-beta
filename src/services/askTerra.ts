import { requireSupabase } from './supabase'

export interface AskTerraResponse {
  narrative: string
  highlights: string[]
  remaining: number
}

export class AskTerraQuotaError extends Error {
  remaining = 0
  constructor(message: string) {
    super(message)
    this.name = 'AskTerraQuotaError'
  }
}

export class AskTerraAuthRequiredError extends Error {
  constructor() {
    super('Sign in to ask Terra.')
    this.name = 'AskTerraAuthRequiredError'
  }
}

// Generic single-shot explainer, callable from any page: `subject` is a
// one-line label for what's being asked about, `context` is whatever
// structured facts that page already has. Formerly travel-trip-specific
// (destination/window/verdict) — generalized so any page can embed it
// (see src/ui/AskTerraEmbed.vue), not just the travel advisory.
export async function askTerra(
  subject: string,
  context: Record<string, unknown>,
): Promise<AskTerraResponse> {
  const supabase = requireSupabase()
  const { data: sessionData } = await supabase.auth.getSession()
  if (!sessionData.session) throw new AskTerraAuthRequiredError()

  const { data, error } = await supabase.functions.invoke<AskTerraResponse>('ask-terra', {
    body: { subject, context },
  })

  if (error) {
    const ctx = error.context as { status?: number; error?: { message?: string } } | undefined
    if (ctx?.status === 429) {
      const quotaError = new AskTerraQuotaError(
        ctx.error?.message ?? 'Daily limit reached.',
      )
      throw quotaError
    }
    throw error
  }
  if (!data) throw new Error('Ask Terra returned no response.')
  return data
}
