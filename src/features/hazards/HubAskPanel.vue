<script setup lang="ts">
// Phase 12c — one Ask Terra conversation per Hazard Hub, shared across its
// tabs. Uses the multi-turn ask-terra-chat function (server-side history,
// daily quota, sign-in required). The conversation id and visible turns
// persist in sessionStorage per hub, so switching tabs — or reloading —
// keeps the thread. Each question carries the current tab's numbers as
// page_context (data only on the server side).
import { computed, nextTick, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import {
  askTerraChat,
  AskTerraChatAuthRequiredError,
  AskTerraChatQuotaError,
} from '@/services/askTerraChat'

const props = defineProps<{
  hubSlug: string
  hubTitle: string
  context: Record<string, unknown>
}>()

interface Turn { role: 'user' | 'assistant'; content: string }

const auth = useAuthStore()
const STORAGE_KEY = `tw:hub-chat:${props.hubSlug}`
const MAX_CONTEXT_CHARS = 3800

function load(): { conversationId: string | null; turns: Turn[] } {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as { conversationId: string | null; turns: Turn[] }
  } catch { /* storage unavailable */ }
  return { conversationId: null, turns: [] }
}

const saved = load()
const conversationId = ref<string | null>(saved.conversationId)
const turns = ref<Turn[]>(saved.turns)
const input = ref('')
const sending = ref(false)
const error = ref<string | null>(null)
const remaining = ref<number | null>(null)
const listEl = ref<HTMLElement | null>(null)

function persist() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      conversationId: conversationId.value,
      turns: turns.value.slice(-20),
    }))
  } catch { /* storage unavailable */ }
}

// Strip undefined fields and keep under the server's 4 KB cap; if the tab
// summary pushes it over, send the headline numbers alone.
function compactContext(): Record<string, unknown> {
  const full = JSON.parse(JSON.stringify(props.context)) as Record<string, unknown>
  if (JSON.stringify(full).length <= MAX_CONTEXT_CHARS) return full
  const { tab: _tab, ...rest } = full
  return rest
}

const suggestions = computed(() => [
  `What stands out in the ${props.hubTitle.toLowerCase()} numbers right now?`,
  'Is this week higher or lower than normal, and why might that be?',
  'Where is most of the activity concentrated?',
])

async function send(text?: string) {
  const message = (text ?? input.value).trim()
  if (!message || sending.value) return
  error.value = null
  sending.value = true
  turns.value = [...turns.value, { role: 'user', content: message }]
  input.value = ''
  await nextTick(() => listEl.value?.scrollTo({ top: listEl.value.scrollHeight }))
  try {
    const res = await askTerraChat({
      ...(conversationId.value ? { conversationId: conversationId.value } : {}),
      message,
      pageContext: compactContext(),
    })
    conversationId.value = res.conversationId
    remaining.value = res.remaining
    turns.value = [...turns.value, { role: 'assistant', content: res.message.content }]
  } catch (e) {
    turns.value = turns.value.slice(0, -1)
    input.value = message
    if (e instanceof AskTerraChatAuthRequiredError) error.value = 'Sign in to ask Terra about this hub.'
    else if (e instanceof AskTerraChatQuotaError) error.value = e.message
    else error.value = e instanceof Error ? e.message : 'Something went wrong.'
  } finally {
    sending.value = false
    persist()
    await nextTick(() => listEl.value?.scrollTo({ top: listEl.value.scrollHeight }))
  }
}

function newThread() {
  conversationId.value = null
  turns.value = []
  error.value = null
  persist()
}
</script>

<template>
  <div class="rounded-2xl border border-white/10 bg-surface-1 p-4">
    <div class="flex items-center justify-between gap-3 mb-3">
      <p class="text-sm font-semibold text-ink-primary">Ask Terra · {{ hubTitle }}</p>
      <div class="flex items-center gap-3 text-xs">
        <button v-if="turns.length" type="button" class="text-ink-muted hover:text-ink-primary" @click="newThread">
          New thread
        </button>
        <RouterLink to="/ask" class="text-accent hover:underline">Full chat →</RouterLink>
      </div>
    </div>

    <template v-if="!auth.configured">
      <p class="text-ink-muted text-sm">Ask Terra isn't available in this build.</p>
    </template>
    <template v-else-if="!auth.isAuthed">
      <p class="text-ink-muted text-sm">
        Ask questions about the numbers on this hub — one conversation follows you across Overview, Metrics and Data.
      </p>
      <RouterLink
        to="/auth/sign-in"
        class="inline-flex mt-3 text-sm px-4 py-2 rounded-full border border-accent/40 text-accent hover:bg-accent/[0.08] transition-colors"
      >Sign in to ask</RouterLink>
    </template>
    <template v-else>
      <div v-if="turns.length" ref="listEl" class="max-h-80 overflow-y-auto space-y-3 mb-3 pr-1" aria-live="polite">
        <div
          v-for="(t, i) in turns"
          :key="i"
          class="text-sm leading-relaxed rounded-xl px-3 py-2"
          :class="t.role === 'user' ? 'bg-accent/10 text-ink-primary ml-8' : 'bg-surface-2 text-ink-primary mr-8'"
        >{{ t.content }}</div>
        <p v-if="sending" class="text-ink-muted text-xs">Terra is thinking…</p>
      </div>
      <div v-else class="flex flex-wrap gap-2 mb-3">
        <button
          v-for="s in suggestions"
          :key="s"
          type="button"
          class="text-xs px-3 py-1.5 rounded-full border border-white/10 text-ink-muted hover:text-ink-primary hover:border-white/20 text-left"
          :disabled="sending"
          @click="send(s)"
        >{{ s }}</button>
      </div>

      <form class="flex gap-2" @submit.prevent="send()">
        <input
          v-model="input"
          type="text"
          maxlength="800"
          :placeholder="`Ask about ${hubTitle.toLowerCase()} data…`"
          aria-label="Ask Terra a question"
          class="flex-1 h-10 px-3 rounded-lg bg-surface-2 border border-white/10 text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-accent/50"
        />
        <button
          type="submit"
          :disabled="sending || !input.trim()"
          class="h-10 px-4 rounded-lg bg-accent text-surface-0 text-sm font-semibold disabled:opacity-40"
        >Ask</button>
      </form>
      <p v-if="error" class="text-danger text-xs mt-2">{{ error }}</p>
      <p v-else class="text-ink-dim text-[11px] mt-2">
        Terra sees this hub's numbers and your current tab.<span v-if="remaining !== null"> {{ remaining }} questions left today.</span>
      </p>
    </template>
  </div>
</template>
