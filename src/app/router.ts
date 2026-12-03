import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  { path: '/',               name: 'home',           component: () => import('@/features/home/HomeView.vue') },
  { path: '/explore',        name: 'explore',        component: () => import('@/features/explore/ExploreView.vue') },
  { path: '/events',         name: 'events',         component: () => import('@/features/events/GlobalEventsView.vue') },
  { path: '/events/map',     name: 'events-map',     component: () => import('@/features/events/EventsMapView.vue') },
  { path: '/travel',         name: 'travel',         component: () => import('@/features/travel/TravelView.vue') },
  { path: '/travel/verdict', name: 'travel-verdict', component: () => import('@/features/travel/VerdictView.vue') },
  { path: '/alerts',         name: 'alerts',         component: () => import('@/features/alerts/AlertsView.vue') },
  { path: '/shelters',       name: 'shelters',       component: () => import('@/features/guidance/SheltersView.vue') },
  { path: '/bookmarks',      name: 'bookmarks',      component: () => import('@/features/bookmarks/BookmarksView.vue') },
  {
    path: '/ocean', name: 'ocean',
    component: () => import('@/features/monitoring/OceanDashboardView.vue'),
  },
  {
    path: '/monitoring/ocean', name: 'monitoring-ocean',
    component: () => import('@/features/monitoring/OceanDashboardView.vue'),
  },
  {
    path: '/submarines', name: 'submarines',
    component: () => import('@/features/stubs/ComingSoonView.vue'),
    props: { title: 'Submarines', subtitle: 'Live telemetry and mission tracking from DataSnake submersible deployments — coming soon.', icon: 'anchor' },
  },
  {
    path: '/ufo', name: 'ufo',
    component: () => import('@/features/stubs/ComingSoonView.vue'),
    props: { title: 'UFO Sightings', subtitle: 'Correlated UAP reports from NUFORC, FAA, and community sources — coming soon.', icon: 'eye' },
  },
  {
    path: '/discover', name: 'discover',
    component: () => import('@/features/stubs/ComingSoonView.vue'),
    props: { title: 'Discover', subtitle: 'Curated environmental stories, field reports, and sensor spotlights from the DataSnake network — coming soon.', icon: 'compass' },
  },
  { path: '/auth/sign-in',   name: 'sign-in',        component: () => import('@/features/auth/SignInView.vue') },
  { path: '/auth/callback',  name: 'auth-callback',  component: () => import('@/features/auth/AuthCallbackView.vue') },
  { path: '/auth/reset',     name: 'auth-reset',     component: () => import('@/features/auth/ResetPasswordView.vue') },
  { path: '/about',          name: 'about',          component: () => import('@/features/fundraiser/AboutView.vue') },
  { path: '/ask',            name: 'ask',            component: () => import('@/features/ask/AskTerraView.vue') },
  { path: '/blog',           name: 'blog',           component: () => import('@/features/blog/BlogIndexView.vue') },
  { path: '/blog/:slug',     name: 'blog-post',      component: () => import('@/features/blog/BlogPostView.vue') },

  // Phase 9.12 — Insurance MVP. Public dashboard at /insurance — partner
  // demo + LinkedIn / X share asset. FEMA NRI county-level data plus
  // live cross-reference to the events pipeline.
  // Phase 9 (rebuild) — cut the mock-data-only modules (Command Center,
  // EP Curves, Parametric, Claims, Pipeline Showcase): each presupposed a
  // DataSnake sensor fleet that doesn't exist. Kept only what's real or
  // realistically achievable from data we actually have.
  { path: '/insurance',            name: 'insurance',            component: () => import('@/features/insurance/InsuranceDashboardView.vue') },
  { path: '/insurance/verdict',    name: 'insurance-verdict',    component: () => import('@/features/insurance/RiskVerdictView.vue') },
  { path: '/insurance/portfolio',  name: 'insurance-portfolio',  component: () => import('@/features/insurance/PortfolioView.vue') },
  // Phase 9.14 — Authed CSV upload of an insurer's policy book. RLS-gated per tenant.
  { path: '/insurance/portfolio/upload', name: 'insurance-portfolio-upload', component: () => import('@/features/insurance/PortfolioUploadView.vue') },
  // Phase 9.12.2 — Glossary: every per-card explainer rendered fully-expanded.
  { path: '/insurance/glossary',   name: 'insurance-glossary',   component: () => import('@/features/insurance/GlossaryView.vue') },
  // Phase 9.13 — Public docs for the Insurance Risk API (POST endpoint).
  // Phase 7b — consolidated into /developers (one API reference app-wide,
  // not one per vertical); redirect keeps any existing bookmark working.
  { path: '/insurance/api', redirect: '/developers' },
  // Phase 2 (Weather Intelligence retirement) — rehomed from the retired
  // /weather-intelligence/underwriting: FEMA NRI alone vs FEMA NRI + live modifiers.
  { path: '/insurance/underwriting', name: 'insurance-underwriting', component: () => import('@/features/insurance/UnderwritingView.vue') },
  // Phase 9 (rebuild) — bookmarks to the cut pages redirect to Overview
  // rather than 404ing.
  { path: '/insurance/map',        redirect: '/insurance' },
  { path: '/insurance/ep-curves',  redirect: '/insurance' },
  { path: '/insurance/parametric', redirect: '/insurance' },
  { path: '/insurance/claims',     redirect: '/insurance' },
  { path: '/insurance/pipeline',   redirect: '/insurance' },

  // Phase 4 — Tornado hub. Built in stages: "Live now" (live NWS alert
  // climatology) is real now; "Coming next"/"On the roadmap" render as
  // honest "not yet live" placeholders rather than faked data.
  { path: '/hazards/tornado', name: 'hazards-tornado', component: () => import('@/features/hazards/tornado/TornadoHubView.vue') },
  // Phase 10 — Earthquake hub (originally labeled "Seismic" — renamed in
  // Phase 10.1 since only category='earthquake' is tracked here, not the
  // broader kind='seismic' volcano/tsunami scope). Second hazard, same
  // pattern, reusing the generic rollup infra unchanged (no new
  // migration needed).
  { path: '/hazards/earthquake', name: 'hazards-earthquake', component: () => import('@/features/hazards/earthquake/EarthquakeHubView.vue') },
  { path: '/hazards/seismic', redirect: '/hazards/earthquake' },
  // Phase 11 — Flood hub. Third hazard, same ingest-weather pipeline as
  // Tornado (just category='flood'), same generic rollup infra.
  { path: '/hazards/flood', name: 'hazards-flood', component: () => import('@/features/hazards/flood/FloodHubView.vue') },

  // Phase 7b — consolidated app-wide API reference (was /insurance/api).
  { path: '/developers', name: 'developers', component: () => import('@/features/developers/ApiReferenceView.vue') },

  // Phase 11 — Location Risk vertical. Search a place, see its historical
  // disaster record (earthquakes, wildfires, floods, storms, volcanoes)
  // pulled from the existing events_near RPC. Replaces the synthetic-demo
  // AI Models section — this is a real feature over real ingested data.
  { path: '/location-risk', name: 'location-risk', component: () => import('@/features/location-risk/LocationRiskView.vue') },

  // Phase 9.8 — admin signup is OUTSIDE the gated /admin/* layout because
  // a non-admin user must be able to reach it (that's the whole point).
  { path: '/admin/sign-up',  name: 'admin-sign-up',  component: () => import('@/features/admin/AdminSignUpView.vue') },

  // Phase 9.8 / 9.9 / 9.10 — admin-gated routes. AdminLayout enforces auth +
  // is_admin role and conditionally renders the matched child view.
  {
    path: '/admin',
    component: () => import('@/features/admin/AdminLayout.vue'),
    meta: { requiresAdmin: true },
    children: [
      { path: '',          redirect: '/admin/blog' },
      { path: 'blog',      name: 'admin-blog',     component: () => import('@/features/admin/AdminBlogListView.vue') },
      { path: 'blog/new',  name: 'admin-blog-new', component: () => import('@/features/admin/AdminBlogGeneratorView.vue') },
      { path: 'blog/:id',  name: 'admin-blog-edit',component: () => import('@/features/admin/AdminBlogEditView.vue') },
      { path: 'health',    name: 'admin-health',   component: () => import('@/features/admin/AdminHealthView.vue') },
      // Phase 9.13 — Insurance Risk API key issuance + revocation.
      { path: 'api-keys',  name: 'admin-api-keys', component: () => import('@/features/admin/AdminApiKeysView.vue') },
      // Phase 9.17 — LinkedIn auto-poster: drafts queue + edit.
      { path: 'linkedin',                 name: 'admin-linkedin',          component: () => import('@/features/admin/AdminLinkedinListView.vue') },
      // Phase 9.17.1 — OAuth connect + callback (placed BEFORE :id so it doesn't collide).
      { path: 'linkedin/connect',         name: 'admin-linkedin-connect',  component: () => import('@/features/admin/AdminLinkedinConnectView.vue') },
      { path: 'linkedin/oauth-callback',  name: 'admin-linkedin-callback', component: () => import('@/features/admin/AdminLinkedinCallbackView.vue') },
      { path: 'linkedin/:id',             name: 'admin-linkedin-edit',     component: () => import('@/features/admin/AdminLinkedinEditView.vue') },
      // Phase 9.16 — Operations Console: unified admin workspace.
      {
        path: 'console',
        component: () => import('@/features/admin/console/OpsConsoleLayout.vue'),
        children: [
          { path: '',         redirect: '/admin/console/overview' },
          { path: 'overview', name: 'admin-console-overview', component: () => import('@/features/admin/console/OverviewTab.vue') },
          { path: 'devices',  name: 'admin-console-devices',  component: () => import('@/features/admin/console/DevicesTab.vue') },
          { path: 'streams',  name: 'admin-console-streams',  component: () => import('@/features/admin/console/StreamsTab.vue') },
          { path: 'apis',     name: 'admin-console-apis',     component: () => import('@/features/admin/console/ApisTab.vue') },
          { path: 'monitor',  name: 'admin-console-monitor',  component: () => import('@/features/admin/console/MonitoringTab.vue') },
          { path: 'impact',   name: 'admin-console-impact',   component: () => import('@/features/admin/console/InsuranceImpactTab.vue') },
        ],
      },
    ],
  },

  { path: '/settings',       name: 'settings',       component: () => import('@/features/guidance/SettingsView.vue') },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})
