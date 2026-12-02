// ── Kivora Tool Registry ──
// All tool definitions, handlers, and response builders in one place.
// Sandbox providers: Daytona (primary) → Cloudflare Sandbox → Judge0 (fallback)

import { getEnvVar } from '@/lib/cfEnv'
import { runJudge0 as _runJudge0Shared, setJudge0Config as _setJudge0ConfigShared } from '@/lib/judge0'
import { runCodeFast as _runCodeFastShared, runOnlineCompiler as _runOnlineCompilerShared } from '@/lib/runCode'
import { getPrimaryClientAsync, MODEL_FAST, VISION_MODEL } from '@/lib/groq'
import { vfsWrite, vfsRead, vfsList, vfsDelete, buildWorkspaceScript, parseCapturedOutput, normalizeWorkspace, formatBytes, bytesToB64 } from '@/lib/vfs'
import { parseRepoInput, tarballUrls, gitlabProjectApi, parseTar, gunzip, stripCommonRoot, asciiSafePath, repoUrlError, CLONE_UA, CLONE_LIMITS } from '@/lib/gitTarball'
import { readPageContent, browserRunScreenshot, isBrowserRunConfigured, underBudget } from '@/lib/browser/render.mjs'

// Async key loader — reads from Cloudflare secrets at request time.
// Must be called inside handler functions (not at module level).
async function getApiKeys() {
  const [
    tavily, brave, firecrawl, newsapi, newsdata,
    alphavantage, pixabay
  ] = await Promise.all([
    getEnvVar('TAVILY_API_KEY'),
    getEnvVar('BRAVE_SEARCH_API_KEY'),
    getEnvVar('FIRECRAWL_API_KEY'),
    getEnvVar('NEWSAPI_KEY'),
    getEnvVar('NEWSDATA_KEY'),
    getEnvVar('ALPHAVANTAGE_KEY'),
    getEnvVar('PIXABAY_KEY'),
  ])
  return {
    TAVILY_API_KEY: tavily || '',
    BRAVE_API_KEY: brave || '',
    FIRECRAWL_API_KEY: firecrawl || '',
    NEWSAPI_KEY: newsapi || '',
    NEWSDATA_KEY: newsdata || '',
    ALPHAVANTAGE_KEY: alphavantage || '',
    PIXABAY_KEY: pixabay || '',
  }
}


// ── Sandbox Configuration ──
// NOTE: On Cloudflare Pages, process.env has empty values for secrets.
// The route.js reads secrets via getEnvVar() and passes them to the
// sandbox modules via setters (setDaytonaApiKey, setDockerHost, etc.).
// We use dynamic availability checks instead of static booleans so the
// handlers pick up credentials set at request time.
let SANDBOX_URL = (process.env.KIVORA_SANDBOX_URL || '').replace(/\/$/, '')
let SANDBOX_API_KEY = process.env.KIVORA_SANDBOX_KEY || ''

/** Runtime wiring for CF Pages — routes call this with getEnvVar() values. */
function setToolSandboxConfig(url, apiKey) {
  if (url) SANDBOX_URL = String(url).trim().replace(/\/$/, '')
  if (apiKey) SANDBOX_API_KEY = String(apiKey).trim()
}

// ── Daytona Sandbox Configuration (primary provider) ──
const DAYTONA_API_KEY = process.env.DAYTONA_API_KEY || ''

// ── Docker Sandbox Configuration (self-hosted fallback) ──
const DOCKER_HOST_URL = (process.env.DOCKER_HOST_URL || '').replace(/\/$/, '')

// Dynamic availability checks — work on CF Pages where secrets are
// set at request time via setters, not at import time via process.env
async function isDaytonaAvailable() {
  try {
    const mod = await import('@/lib/daytona')
    return mod.isDaytonaAvailable()
  } catch { return false }
}
async function isDockerAvailable() {
  try {
    const mod = await import('@/lib/dockerSandbox')
    return mod.isDockerSandboxAvailable()
  } catch { return false }
}
function isCloudflareSandboxAvailable() {
  return !!SANDBOX_URL && !!SANDBOX_API_KEY
}

// Map Judge0 language IDs to sandbox commands
const LANG_TO_SANDBOX = {
  71: 'python3',   // Python 3
  63: 'node',      // JavaScript (Node.js)
  74: 'npx tsx',   // TypeScript
  62: 'java',      // Java
  54: 'g++',       // C++
  50: 'gcc',       // C
  60: 'go',        // Go
  73: 'rustc',     // Rust
  72: 'ruby',      // Ruby
  68: 'php',       // PHP
  46: 'bash',      // Bash
  82: 'sqlite3',   // SQL
}

function getSandboxHeaders() {
  const h = { 'Content-Type': 'application/json' }
  if (SANDBOX_API_KEY) h['Authorization'] = `Bearer ${SANDBOX_API_KEY}`
  return h
}

// Try sandbox first, fall back to Judge0
async function sandboxExec(sandboxId, command, timeout = 30000) {
  const url = `${SANDBOX_URL}/exec?sandbox_id=${encodeURIComponent(sandboxId)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: getSandboxHeaders(),
    body: JSON.stringify({ command, timeout, cwd: '/workspace' }),
  })
  if (!res.ok) throw new Error(`Sandbox error: ${res.status}`)
  return res.json()
}

async function sandboxRunCode(sandboxId, code, language = 'python') {
  const url = `${SANDBOX_URL}/run-code?sandbox_id=${encodeURIComponent(sandboxId)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: getSandboxHeaders(),
    body: JSON.stringify({ code, language }),
  })
  if (!res.ok) throw new Error(`Sandbox error: ${res.status}`)
  return res.json()
}

async function sandboxWriteFile(sandboxId, path, content) {
  const url = `${SANDBOX_URL}/files/write?sandbox_id=${encodeURIComponent(sandboxId)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: getSandboxHeaders(),
    body: JSON.stringify({ path, content }),
  })
  if (!res.ok) throw new Error(`Sandbox error: ${res.status}`)
  return res.json()
}

async function sandboxReadFile(sandboxId, path) {
  const url = `${SANDBOX_URL}/files/read?sandbox_id=${encodeURIComponent(sandboxId)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: getSandboxHeaders(),
    body: JSON.stringify({ path }),
  })
  if (!res.ok) throw new Error(`Sandbox error: ${res.status}`)
  return res.json()
}

// ══════════════════════════════════════════
// TOOL DEFINITIONS (Groq function schemas)
// ══════════════════════════════════════════

const toolDefs = [
  // ── 1. WEB SEARCH ──
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the web for current information, real-time data, news, prices, facts, or anything that requires up-to-date knowledge. Uses multiple search providers in parallel (Tavily, Brave Search, Firecrawl, DuckDuckGo) and merges results for maximum coverage.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'The search query' }
        },
        required: ['query']
      }
    }
  },

  // ── 2. EXECUTE CODE ──
  {
    type: 'function',
    function: {
      name: 'execute_code',
      description: 'Execute code in a sandbox environment and return the output. Uses Cloudflare Sandbox (with internet access, pip/npm install, file system) when available, otherwise falls back to Judge0. Supports Python, JavaScript, TypeScript, Java, C++, C, Go, Rust, Bash, SQL, Ruby, PHP.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Complete source code to execute' },
          language_id: { type: 'number', description: 'Language ID: 71=Python, 63=JS, 74=TS, 62=Java, 54=C++, 50=C, 60=Go, 73=Rust, 72=Ruby, 68=PHP, 46=Bash, 82=SQL' },
          stdin: { type: 'string', description: 'Optional stdin input' },
          sandbox_id: { type: 'string', description: 'Optional sandbox ID for persistent sessions (default: "default")' }
        },
        required: ['code', 'language_id']
      }
    }
  },

  // ── 3. READ URL ──
  {
    type: 'function',
    function: {
      name: 'read_url',
      description: 'Read and extract the content of a web page URL. Returns clean markdown text. Use when the user shares a URL and wants a summary or analysis.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The URL to read' }
        },
        required: ['url']
      }
    }
  },

  // ── 4. GENERATE IMAGE ──
  {
    type: 'function',
    function: {
      name: 'generate_image',
      description: 'Generate an image from a text description. Use when the user explicitly asks to create, generate, or draw an image, picture, photo, illustration, or icon.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'Detailed image description' },
          size: { type: 'string', description: 'Image size: 1024x1024, 1344x768, 768x1344, 1152x864, 864x1152', enum: ['1024x1024', '1344x768', '768x1344', '1152x864', '864x1152'] }
        },
        required: ['prompt']
      }
    }
  },

  // ── 5. GET WEATHER ──
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description: 'Get current weather conditions and forecast for any city or location. Returns temperature, humidity, wind, conditions, and 3-day forecast.',
      parameters: {
        type: 'object',
        properties: {
          location: { type: 'string', description: 'City name or location (e.g. "Lagos", "Nairobi, Kenya")' }
        },
        required: ['location']
      }
    }
  },

  // ── 6. SEARCH WIKIPEDIA ──
  {
    type: 'function',
    function: {
      name: 'search_wikipedia',
      description: 'Search Wikipedia for encyclopedic knowledge, definitions, biographies, historical events, scientific concepts, and general reference information.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'The search query' },
          lang: { type: 'string', description: 'Wikipedia language code (en, fr, sw, yo, ig, ha, etc.)', default: 'en' }
        },
        required: ['query']
      }
    }
  },

  // ── 7. GET EXCHANGE RATE ──
  {
    type: 'function',
    function: {
      name: 'get_exchange_rate',
      description: 'Get currency exchange rates and convert between currencies. Supports all major currencies including African currencies (NGN, KES, GHS, ZAR, EGP, TZS, UGX, RWF, etc.).',
      parameters: {
        type: 'object',
        properties: {
          from: { type: 'string', description: 'Source currency code (e.g. USD, EUR, NGN)' },
          to: { type: 'string', description: 'Target currency code (e.g. NGN, KES, GHS, ZAR)' },
          amount: { type: 'number', description: 'Amount to convert (default: 1)', default: 1 }
        },
        required: ['from', 'to']
      }
    }
  },

  // ── 8. GET CRYPTO PRICE ──
  {
    type: 'function',
    function: {
      name: 'get_crypto_price',
      description: 'Get real-time cryptocurrency prices, market cap, and 24h change. Supports Bitcoin, Ethereum, and all major cryptocurrencies.',
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'string', description: 'Comma-separated CoinGecko coin IDs (e.g. "bitcoin,ethereum,solana")' },
          vs_currency: { type: 'string', description: 'Fiat currency for prices (e.g. usd, eur, ngn, kes)', default: 'usd' }
        },
        required: ['ids']
      }
    }
  },

  // ── 9. CALCULATE MATH ──
  {
    type: 'function',
    function: {
      name: 'calculate_math',
      description: 'Perform advanced mathematical calculations, symbolic math, calculus, linear algebra, statistics, or numerical computations. Use for any non-trivial math that requires precision beyond mental arithmetic.',
      parameters: {
        type: 'object',
        properties: {
          expression: { type: 'string', description: 'The mathematical expression or description of what to calculate (e.g. "integral of x^2 from 0 to 10", "eigenvalues of [[1,2],[3,4]]")' },
          code: { type: 'string', description: 'Python code using numpy/scipy/sympy to compute the result. Provide complete runnable code.' }
        },
        required: ['expression']
      }
    }
  },

  // ── 10. FORMAT JSON ──
  {
    type: 'function',
    function: {
      name: 'format_json',
      description: 'Format, validate, minify, or transform JSON, YAML, or TOML data. Use when the user has malformed data or needs to pretty-print/convert structured data.',
      parameters: {
        type: 'object',
        properties: {
          data: { type: 'string', description: 'The raw data to format or validate' },
          input_format: { type: 'string', description: 'Input format: json, yaml, toml, csv', enum: ['json', 'yaml', 'toml', 'csv'], default: 'json' },
          output_format: { type: 'string', description: 'Desired output format: json, yaml, toml, csv, minified_json', enum: ['json', 'yaml', 'toml', 'csv', 'minified_json'], default: 'json' }
        },
        required: ['data']
      }
    }
  },

  // ── 11. COLOR PALETTE ──
  {
    type: 'function',
    function: {
      name: 'color_palette',
      description: 'Generate a harmonious color palette from a theme, mood, or description. Returns hex codes, RGB values, and color names.',
      parameters: {
        type: 'object',
        properties: {
          theme: { type: 'string', description: 'Theme or mood description (e.g. "sunset over Lagos", "modern fintech app", "African wax print patterns")' },
          count: { type: 'number', description: 'Number of colors to generate (3-10, default 5)', default: 5 }
        },
        required: ['theme']
      }
    }
  },

  // ── 12. GENERATE QR CODE ──
  {
    type: 'function',
    function: {
      name: 'generate_qr_code',
      description: 'Generate a QR code for a URL, text, email, phone number, or WiFi credentials. Returns a QR code image URL.',
      parameters: {
        type: 'object',
        properties: {
          data: { type: 'string', description: 'The data to encode (URL, text, email, phone, etc.)' },
          size: { type: 'number', description: 'Image size in pixels (default 300)', default: 300 }
        },
        required: ['data']
      }
    }
  },

  // ── 13. CHECK WEBSITE ──
  {
    type: 'function',
    function: {
      name: 'check_website',
      description: 'Check if a website is up, get its HTTP status, response time, and server info. Use for debugging deployment issues or checking site availability.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The URL to check' }
        },
        required: ['url']
      }
    }
  },

  // ── 14. WEB SCRAPE ──
  {
    type: 'function',
    function: {
      name: 'web_scrape',
      description: 'Extract structured data from a web page — tables, lists, headings, links, contacts, prices. Returns organized data. Use when the user needs specific data extracted from a page.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The URL to scrape' },
          selector: { type: 'string', description: 'Optional: CSS selector or description of what to extract (e.g. "table", "product prices", "contact info")' }
        },
        required: ['url']
      }
    }
  },

  // ── SCREENSHOT PAGE — kitesurf-rendered screenshot via Browser Run ──
  {
    type: 'function',
    function: {
      name: 'screenshot_page',
      description: 'Take a real rendered screenshot of any webpage — the page is loaded with full JavaScript (Cloudflare Kitesurf engine), so SPAs and JS-heavy sites capture correctly. Use when the user wants to SEE a page, visually check a deployed site, verify a design, or compare how a site looks. Returns the image plus a short text teaser of the page content.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The URL to screenshot' },
          full_page: { type: 'boolean', description: 'Capture the full scrollable page instead of just the viewport (default false)' },
          viewport: { type: 'string', description: 'Device viewport: "desktop" (1440x900, default) or "mobile" (390x844)' }
        },
        required: ['url']
      }
    }
  },

  // ── 15. SEARCH NEWS ──
  {
    type: 'function',
    function: {
      name: 'search_news',
      description: 'Search for recent news articles on any topic. Returns headlines, sources, dates, and descriptions. Use for current events, trending topics, or topic-specific news.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'The news search query' },
          country: { type: 'string', description: 'Country code for regional news (e.g. ng, ke, gh, za, us, gb)', default: 'us' }
        },
        required: ['query']
      }
    }
  },

  // ── 16. GET STOCK PRICE ──
  {
    type: 'function',
    function: {
      name: 'get_stock_price',
      description: 'Get stock/equity prices, company overview, and market data. Supports US and major global exchanges. Use for stock quotes, company financials, or market analysis.',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Stock ticker symbol (e.g. AAPL, TSLA, NSE:ACCESS)' },
          function_type: { type: 'string', description: 'Type of data: quote, overview, time_series', enum: ['quote', 'overview', 'time_series'], default: 'quote' }
        },
        required: ['symbol']
      }
    }
  },

  // ── 17. SEARCH IMAGES ──
  {
    type: 'function',
    function: {
      name: 'search_images',
      description: 'Search for images on the web by keyword. Returns image URLs, thumbnails, and descriptions. Use for reference images, design inspiration, or visual research.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Image search query' },
          count: { type: 'number', description: 'Number of images to return (1-20, default 6)', default: 6 }
        },
        required: ['query']
      }
    }
  },

  // ── 18. TRANSLATE TEXT ──
  {
    type: 'function',
    function: {
      name: 'translate_text',
      description: 'Translate text between languages. Supports 100+ languages including Swahili, Yoruba, Igbo, Hausa, Amharic, Zulu, French, Arabic, Portuguese, and all major world languages.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The text to translate' },
          from: { type: 'string', description: 'Source language code (e.g. en, sw, yo, ig, ha, fr, ar, pt)' },
          to: { type: 'string', description: 'Target language code (e.g. sw, yo, ig, ha, fr, ar, pt, en)' }
        },
        required: ['text', 'to']
      }
    }
  },

  // ── 19. SEARCH PAST CHATS ──
  {
    type: 'function',
    function: {
      name: 'search_past_chats',
      description: "Search the user's past conversation history on Kivora. Use when the user asks about previous conversations or references a past chat.",
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query to find in past conversations' },
          limit: { type: 'number', description: 'Max number of results (1-10, default 3)', default: 3 }
        },
        required: ['query']
      }
    }
  },

  // ── 20. GENERATE MAP ──
  {
    type: 'function',
    function: {
      name: 'generate_map',
      description: 'Generate an interactive map showing one or more locations. Returns location data for rendering an HTML map artifact. Use for location queries or geographic visualization.',
      parameters: {
        type: 'object',
        properties: {
          locations: { type: 'string', description: 'Comma-separated locations to display (e.g. "Lagos, Nigeria", "Nairobi; Mombasa; Kisumu")' },
          title: { type: 'string', description: 'Title for the map', default: 'Location Map' }
        },
        required: ['locations']
      }
    }
  },

  // ── 21. SANDBOX EXEC ── (Daytona → Docker → Cloudflare Sandbox → Judge0)
  {
    type: 'function',
    function: {
      name: 'sandbox_exec',
      description: 'Execute a shell command in a sandbox. On Kivora the command runs with the user\'s PERSISTENT WORKSPACE mounted: files already in the workspace (sandbox_file) are staged into the run, and files the command creates are AUTO-SAVED back to the workspace (returned in saved_files) — they survive across sessions. Use for installing packages, running scripts, generating artifacts, or any command-line task.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Shell command to execute (e.g. "pip install pandas", "npm init -y", "git clone https://...")' },
          sandbox_id: { type: 'string', description: 'Sandbox ID for session persistence (default: "default"). Same ID = same sandbox.' },
          timeout: { type: 'number', description: 'Timeout in ms (default: 30000, max: 120000)', default: 30000 }
        },
        required: ['command']
      }
    }
  },

  // ── 22. SANDBOX FILE OPERATION ──
  {
    type: 'function',
    function: {
      name: 'sandbox_file',
      description: 'Read, write, list, or manage files in the user\'s PERSISTENT workspace. Files survive across sessions and conversations (Kivora Workspace, backed by the user\'s account). Use to save anything the user should keep: reports, code, CSVs, diagrams. Paths are workspace-relative (e.g. "report.pdf", "src/main.py").',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'File operation: read, write, ls, mkdir, rm', enum: ['read', 'write', 'ls', 'mkdir', 'rm'] },
          path: { type: 'string', description: 'File or directory path (e.g. "/workspace/report.pdf", "/workspace/src/")' },
          content: { type: 'string', description: 'File content (required for write action)' },
          sandbox_id: { type: 'string', description: 'Sandbox ID (default: "default")' }
        },
        required: ['action', 'path']
      }
    }
  },

  // ── 23. SANDBOX GIT ──
  {
    type: 'function',
    function: {
      name: 'sandbox_git',
      description: 'Clone a git repository for analysis, modification, or building. Prefers Daytona/Docker/Cloudflare Sandbox when configured; otherwise (e.g. on Kivora Pages) clones GitHub/GitLab repos into the user\'s PERSISTENT workspace as a tarball snapshot — full working tree of the branch, no history — where files survive across sessions, are readable with sandbox_file, and auto-stage into sandbox_exec runs. Use when the user wants to analyze, explore, or work with a GitHub/GitLab repo.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Git repository URL (e.g. "https://github.com/user/repo")' },
          branch: { type: 'string', description: 'Branch to checkout (default: main)' },
          target_dir: { type: 'string', description: 'Target directory name in /workspace (default: repo name)' },
          sandbox_id: { type: 'string', description: 'Sandbox ID (default: "default")' }
        },
        required: ['url']
      }
    }
  },

  // ── 24. GENERATE DOWNLOADABLE FILE ──
  {
    type: 'function',
    function: {
      name: 'generate_downloadable',
      description: 'Create a file that the user can download. Supports CSV, JSON, PDF, TXT, MD, HTML, SVG, and other text-based formats. The file is created in the sandbox and a download link is returned.',
      parameters: {
        type: 'object',
        properties: {
          filename: { type: 'string', description: 'File name (e.g. "report.csv", "data.json", "diagram.svg")' },
          content: { type: 'string', description: 'File content' },
          content_type: { type: 'string', description: 'MIME type hint (e.g. text/csv, application/json, image/svg+xml)', default: 'auto-detect' }
        },
        required: ['filename', 'content']
      }
    }
  },

  // ── 26. WORKSPACE SEARCH (v5.31.2) ──
  {
    type: 'function',
    function: {
      name: 'workspace_search',
      description: 'Search the user\'s personal Workspace: file and folder names, project names, task titles and notes, document titles and contents. Read-only. Use when the user asks to find anything they saved.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'What to look for (minimum 2 characters)' }
        },
        required: ['query']
      }
    }
  },

  // ── 27. WORKSPACE PROJECTS (v5.31.2) ──
  {
    type: 'function',
    function: {
      name: 'workspace_projects',
      description: 'Work with the user\'s Workspace projects: list them, summarize progress, suggest a plan from an idea (read-only), or create/update a project. Create and update REQUIRE confirmation: call without confirm first, show the returned intent to the user, then call again with confirm:true only after they agree.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'summarize', 'suggest_plan', 'create', 'update'], description: 'What to do' },
          project_id: { type: 'string', description: 'Project id (for summarize / update)' },
          name: { type: 'string', description: 'Project name (create / update)' },
          description: { type: 'string', description: 'Project description (create / update)' },
          objective: { type: 'string', description: 'Project objective (create / update)' },
          status: { type: 'string', enum: ['not_started', 'in_progress', 'on_hold', 'completed', 'archived'], description: 'New status (update)' },
          start_date: { type: 'string', description: 'Start date YYYY-MM-DD (create / update)' },
          target_date: { type: 'string', description: 'Target date YYYY-MM-DD (create / update)' },
          milestones: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, date: { type: 'string' } } }, description: 'Milestone list (create)' },
          idea: { type: 'string', description: 'The user\'s idea (suggest_plan)' },
          confirm: { type: 'boolean', description: 'Must be true to actually create/update. Omit on the first call to get the intent to show the user.' }
        },
        required: ['action']
      }
    }
  },

  // ── 28. WORKSPACE TASKS (v5.31.2) ──
  {
    type: 'function',
    function: {
      name: 'workspace_tasks',
      description: 'Work with the user\'s Workspace tasks: list/summarize (read-only), suggest a subtask breakdown (read-only), organize the day, or create/update a task. There is NO delete: tasks can never be silently removed. Create and update REQUIRE confirmation: call without confirm first, show the returned intent, then call again with confirm:true after the user agrees.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'summarize', 'breakdown', 'apply_subtasks', 'organize_day', 'create', 'update'], description: 'What to do' },
          task_id: { type: 'string', description: 'Task id (breakdown / apply_subtasks / update)' },
          view: { type: 'string', enum: ['all', 'today', 'upcoming', 'overdue', 'completed'], description: 'List filter (list / summarize)' },
          title: { type: 'string', description: 'Task title (create / update / breakdown target by name)' },
          notes: { type: 'string', description: 'Task notes (create / update)' },
          priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'], description: 'Priority (create / update)' },
          due_date: { type: 'string', description: 'Due date YYYY-MM-DD (create / update)' },
          project_id: { type: 'string', description: 'Project to attach the task to (create)' },
          subtasks: { type: 'array', items: { type: 'string' }, description: 'Subtask titles (apply_subtasks / create)' },
          confirm: { type: 'boolean', description: 'Must be true to actually create/update/apply. Omit on the first call to get the intent to show the user.' }
        },
        required: ['action']
      }
    }
  },

  // ── 29. WORKSPACE DOCUMENTS (v5.31.2) ──
  {
    type: 'function',
    function: {
      name: 'workspace_documents',
      description: 'Work with the user\'s Workspace documents and notes: list, read real contents, draft new text (read-only preview, nothing saved), create a document, rewrite an existing one, or extract action items. Create and rewrite REQUIRE confirmation: call without confirm first, show the returned intent, then call again with confirm:true after the user agrees. The user always stays in control of their documents.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'read', 'draft', 'create', 'rewrite', 'extract_actions'], description: 'What to do' },
          document_id: { type: 'string', description: 'Document id (read / rewrite / extract_actions)' },
          title: { type: 'string', description: 'Title (list filter / create)' },
          body: { type: 'string', description: 'Markdown body (create / rewrite)' },
          folder: { type: 'string', description: 'Folder (create)' },
          project_id: { type: 'string', description: 'Project to link (create)' },
          confirm: { type: 'boolean', description: 'Must be true to actually create/rewrite. Omit on the first call to get the intent to show the user.' }
        },
        required: ['action']
      }
    }
  },

  // ── 25. RECOMMEND OPPORTUNITIES ──
  {
    type: 'function',
    function: {
      name: 'recommend_opportunities',
      description: 'Search the Kivora opportunity database for income opportunities, business ideas, and side hustles that match the user\'s query. Returns opportunity cards with title, income range, startup cost, and link. Use when the user asks about making money, business ideas, side hustles, income opportunities, or anything related to earning/building.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query matching the user\'s interest (e.g. "freelance writing", "WhatsApp bot business", "SaaS builder")' },
          count: { type: 'number', description: 'Number of results to return (1-5, default 3)', default: 3 }
        },
        required: ['query']
      }
    }
  },

  // ── 26. RUN ON GPU ──
  {
    type: 'function',
    function: {
      name: 'run_on_gpu',
      description: 'Execute Python code on a remote GPU or TPU runtime. Use when the user needs GPU-accelerated computing — ML training, model fine-tuning, deep learning inference, CUDA operations, large-scale data processing. Auto-selects best available GPU backend. Kaggle: free T4/P100 GPU, TPU v3-8. Colab: T4/L4/A100/H100 GPU, v5e1/v6e1/V2-8 TPU. E2B/Codespaces as CPU fallbacks.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Complete Python code to execute on the GPU/TPU runtime. Include all imports.' },
          gpu: { type: 'string', description: 'GPU type: T4 (free, 16GB), L4 (24GB), P100 (16GB), A100 (40/80GB), H100 (80GB). Default: T4', enum: ['T4', 'L4', 'P100', 'A100', 'H100'], default: 'T4' },
          tpu: { type: 'string', description: 'TPU type: v5e1, v6e1, V2-8 (Colab) or v3-8 (Kaggle).', enum: ['v5e1', 'v6e1', 'V2-8', 'v3-8'] },
          platform: { type: 'string', description: 'Force a specific platform: auto (default), daytona, docker, kaggle, colab, e2b, or codespaces.', enum: ['auto', 'daytona', 'docker', 'kaggle', 'colab', 'e2b', 'codespaces'], default: 'auto' },
          install_packages: { type: 'string', description: 'Comma-separated pip packages to install before running (e.g. "transformers,datasets,peft")' },
          timeout: { type: 'number', description: 'Timeout in seconds (default: 120, max: 300)', default: 120 },
        },
        required: ['code']
      }
    }
  },

  // ── 27. RUN CODE (Smart Executor) ──
  {
    type: 'function',
    function: {
      name: 'run_code',
      description: 'Execute code using the best available runtime. Auto-selects between E2B (fastest CPU, 150ms start), Kaggle (free GPU), Colab (premium GPU), and Codespaces (full IDE). Use for any code execution — the system picks the optimal backend. For GPU-specific tasks, prefer run_on_gpu instead.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Complete code to execute. Include all imports. Default language is Python.' },
          language: { type: 'string', description: 'Programming language: python (default), javascript, r, java, bash', enum: ['python', 'javascript', 'r', 'java', 'bash'], default: 'python' },
          platform: { type: 'string', description: 'Force a specific platform: auto (default), daytona, docker, e2b, kaggle, colab, or codespaces.', enum: ['auto', 'daytona', 'docker', 'e2b', 'kaggle', 'colab', 'codespaces'], default: 'auto' },
          install_packages: { type: 'string', description: 'Comma-separated packages to install before running (pip for Python, npm for JS)' },
          timeout: { type: 'number', description: 'Timeout in seconds (default: 120, max: 300)', default: 120 },
        },
        required: ['code']
      }
    }
  },

  // ── 28. DEPLOY SITE ──
  {
    type: 'function',
    function: {
      name: 'deploy_site',
      description: 'Deploy a website to Cloudflare Pages and return a live public URL. Call this AUTOMATICALLY right after building any site/app/project artifact — no need to wait for the user to ask. Also use when the user explicitly wants to publish, deploy, ship, launch or host. Supports multi-file sites (HTML, CSS, JS, images). The site will be live at https://<project>.pages.dev within seconds.',
      parameters: {
        type: 'object',
        properties: {
          project_name: { type: 'string', 'description': 'Unique project name for the deployed site (lowercase, hyphens only, e.g. "my-portfolio" or "weather-dashboard"). Will be used in the URL: https://<project_name>.pages.dev' },
          files: { type: 'array', items: { type: 'object', properties: { path: { type: 'string', description: 'File path relative to site root (e.g. "index.html", "css/style.css", "js/app.js")' }, content: { type: 'string', description: 'File content (text only)' } }, required: ['path', 'content'] }, description: 'Array of files to deploy. Must include at least index.html.' },
          framework: { type: 'string', description: 'Framework preset (optional): nextjs, react, vue, astro, html, static', enum: ['nextjs', 'react', 'vue', 'astro', 'html', 'static'], default: 'static' }
        },
        required: ['project_name', 'files']
      }
    }
  },

  // ── 29. BROWSER USE (v5.30.57 — agentic browsing over the in-house stack) ──
  {
    type: 'function',
    function: {
      name: 'browser_use',
      description: "Navigate to a web page and perform a goal-oriented browsing task on it: summarize, extract links, find contact/pricing info, answer a specific question about the page, or pull structured data. Runs the page through Kivora's in-house browser stack (SSRF-walled) and reasons over the extracted content. Use when web_scrape alone is not enough and a focused answer ABOUT a specific page is needed.",
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'The page to open' },
          task: { type: 'string', description: 'What to do on the page, e.g. "find the pricing plans", "extract all article titles", "what does this company do?"' }
        },
        required: ['url', 'task']
      }
    }
  },

  // ── 30. ANALYZE IMAGE (v5.30.57 — vision) ──
  {
    type: 'function',
    function: {
      name: 'analyze_image',
      description: 'Analyze an image with a vision model: describe it, read text (OCR), answer questions about charts/screenshots/photos, compare visuals, or extract data from tables in images. Accepts an image URL or a base64 data URI. Use when the user shares an image and asks about its content.',
      parameters: {
        type: 'object',
        properties: {
          image: { type: 'string', description: 'Image URL or base64 data URI (data:image/...;base64,...)' },
          question: { type: 'string', description: 'What to answer about the image (default: "Describe this image in detail.")' }
        },
        required: ['image']
      }
    }
  },

  // ── 31. GENERATE SPEECH (v5.30.57 — TTS) ──
  {
    type: 'function',
    function: {
      name: 'generate_speech',
      description: 'Convert text to natural spoken audio (WAV). Use when the user asks to read text aloud, create a voiceover/narration, or produce an audio version of content. Returns a base64 data-URI audio artifact the client can play or download.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Text to speak (up to ~2000 characters per run)' },
          voice: { type: 'string', description: 'Voice name (default Arista-PlayAI; alternatives: Celeste-PlayAI, Chad-PlayAI, Janet-PlayAI, Deedee-PlayAI)' }
        },
        required: ['text']
      }
    }
  },

  // ── 32. TRANSCRIBE AUDIO (v5.30.57 — STT) ──
  {
    type: 'function',
    function: {
      name: 'transcribe_audio',
      description: 'Transcribe speech to text from an audio recording (mp3/wav/m4a/webm/ogg, up to 25MB). Use when the user provides audio to transcribe, meeting notes to extract, or spoken content to quote.',
      parameters: {
        type: 'object',
        properties: {
          audio: { type: 'string', description: 'Audio URL or base64 data URI (data:audio/...;base64,...)' },
          language: { type: 'string', description: 'ISO-639-1 language hint (optional)' }
        },
        required: ['audio']
      }
    }
  },

  // ── 33. MCP CONNECT (v5.30.57 — Model Context Protocol) ──
  {
    type: 'function',
    function: {
      name: 'mcp_connect',
      description: "Connect to an external Model Context Protocol (MCP) server over streamable HTTP and use its tools: list the server's tools, or invoke one by name with JSON arguments. Use when the user asks to plug into an MCP server, list its tools, or call one (e.g. DeepWiki for repository Q&A).",
      parameters: {
        type: 'object',
        properties: {
          server_url: { type: 'string', description: 'MCP streamable-HTTP endpoint (e.g. https://mcp.deepwiki.com/mcp)' },
          action: { type: 'string', enum: ['list', 'call'], description: 'list = enumerate the server tools; call = invoke one tool' },
          tool_name: { type: 'string', description: 'Tool name (required for action=call)' },
          arguments: { type: 'object', description: 'JSON arguments for the tool call' }
        },
        required: ['server_url', 'action']
      }
    }
  },

  // ── 34. DELEGATE AGENT (v5.30.57 — agent-as-tool) ──
  {
    type: 'function',
    function: {
      name: 'delegate_agent',
      description: 'Delegate a focused sub-task to a separate fast AI agent that cannot see this conversation and has NO tools — ideal for self-contained jobs like drafting a short text, reformatting a chunk, classifying a list, or generating variations. Pass the complete context in the task.',
      parameters: {
        type: 'object',
        properties: {
          task: { type: 'string', description: 'Complete, self-contained instructions for the sub-agent' },
          max_tokens: { type: 'number', description: 'Response cap (default 1024, max 2048)' }
        },
        required: ['task']
      }
    }
  }
]

// ══════════════════════════════════════════
// HELPER FUNCTIONS
// ══════════════════════════════════════════

// ── Individual search providers ──

async function searchDuckDuckGo(query) {
  try {
    const ddgRes = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
      { headers: { 'Accept': 'application/json' }, signal: AbortSignal.timeout(6000) }
    )
    if (ddgRes.ok) {
      const ddgData = await ddgRes.json()
      const results = []
      if (ddgData.Abstract) {
        results.push({ title: ddgData.Heading || query, url: ddgData.AbstractURL || '', content: ddgData.Abstract })
      }
      if (ddgData.RelatedTopics) {
        for (const topic of ddgData.RelatedTopics.slice(0, 5)) {
          if (topic.Text && topic.FirstURL) {
            results.push({ title: topic.Text.slice(0, 80), url: topic.FirstURL, content: topic.Text })
          }
        }
      }
      if (results.length > 0) return results
    }
  } catch {}
  return []
}

async function searchTavily(query) {
  const keys = await getApiKeys()
  if (!keys.TAVILY_API_KEY) return null
  try {
    const tavilyRes = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${keys.TAVILY_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, search_depth: 'basic', include_answer: true, max_results: 5 }),
      signal: AbortSignal.timeout(8000),
    })
    if (tavilyRes.ok) {
      const data = await tavilyRes.json()
      return {
        answer: data.answer || '',
        results: (data.results || []).map(r => ({ title: r.title, url: r.url, content: r.content, score: r.score })),
      }
    }
  } catch {}
  return null
}

async function searchBrave(query, count = 8) {
  const keys = await getApiKeys()
  if (!keys.BRAVE_API_KEY) return []
  try {
    const res = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`,
      { headers: { 'X-Subscription-Token': keys.BRAVE_API_KEY, 'Accept': 'application/json' }, signal: AbortSignal.timeout(6000) }
    )
    if (!res.ok) return []
    const data = await res.json()
    return (data.web?.results || []).map(r => ({
      title: r.title || '',
      url: r.url || '',
      content: r.description || '',
      score: 0,
    }))
  } catch {}
  return []
}

async function searchFirecrawl(query, limit = 8) {
  const keys = await getApiKeys()
  if (!keys.FIRECRAWL_API_KEY) return []
  try {
    const res = await fetch('https://api.firecrawl.dev/v1/search', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${keys.FIRECRAWL_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, limit }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return []
    const data = await res.json()
    if (!data.success) return []
    return (data.data || []).map(r => ({
      title: r.title || r.metadata?.title || '',
      url: r.url || r.metadata?.sourceURL || '',
      content: r.snippet || r.description || r.metadata?.description || '',
      score: 0,
    }))
  } catch {}
  return []
}

// ── Main search: run all providers in parallel, merge & deduplicate ──

async function performSearch(query) {
  // Run all available providers in parallel for maximum coverage
  const [ddgResults, tavilyData, braveResults, firecrawlResults] = await Promise.all([
    searchDuckDuckGo(query),
    searchTavily(query),
    searchBrave(query, 8),
    searchFirecrawl(query, 8),
  ])

  // Start with Tavily answer if available (best AI-generated summary)
  let answer = tavilyData?.answer || ''
  const allResults = []
  const seen = new Set()

  // Add Tavily results first (highest quality, scored)
  if (tavilyData?.results) {
    for (const r of tavilyData.results) {
      const key = r.url?.toLowerCase().replace(/\/$/, '')
      if (key && !seen.has(key)) {
        seen.add(key)
        allResults.push({ ...r, source: 'tavily' })
      }
    }
  }

  // Add Brave results
  for (const r of braveResults) {
    const key = r.url?.toLowerCase().replace(/\/$/, '')
    if (key && !seen.has(key)) {
      seen.add(key)
      allResults.push({ ...r, source: 'brave' })
    }
  }

  // Add Firecrawl results
  for (const r of firecrawlResults) {
    const key = r.url?.toLowerCase().replace(/\/$/, '')
    if (key && !seen.has(key)) {
      seen.add(key)
      allResults.push({ ...r, source: 'firecrawl' })
    }
  }

  // Add DuckDuckGo results last (often duplicates, lower quality)
  for (const r of ddgResults) {
    const key = r.url?.toLowerCase().replace(/\/$/, '')
    if (key && !seen.has(key)) {
      seen.add(key)
      allResults.push({ ...r, source: 'duckduckgo' })
    }
  }

  if (allResults.length === 0) return null

  return {
    answer,
    results: allResults.slice(0, 12),
    source: [tavilyData ? 'tavily' : null, braveResults.length ? 'brave' : null, firecrawlResults.length ? 'firecrawl' : null, ddgResults.length ? 'duckduckgo' : null].filter(Boolean).join('+'),
  }
}

// v5.30.30 — read chain moved to lib/browser/render.mjs: Jina first
// (free, no quota) → JS-shell/bot-wall gate → Cloudflare Browser Run
// (kitesurf engine) escalation → degrade back to Jina's text.
async function readUrl(url, creds) {
  const result = await readPageContent(url, { creds })
  if (!result.ok) return null
  return { content: result.content, source: result.source }
}

// Browser Run credentials — the same CF_API_TOKEN/CF_ACCOUNT_ID the
// deploy_site and cf-workersai providers use. The token additionally
// needs the "Browser Run - Edit" permission for these calls.
async function browserRunCreds(ctx) {
  return {
    apiToken: ctx?.cfApiToken || await getEnvVar('CF_API_TOKEN') || '',
    accountId: ctx?.cfAccountId || await getEnvVar('CF_ACCOUNT_ID') || '',
  }
}

// Judge0 execution is centralized in lib/judge0.js (shared with /api/execute).
// JUDGE0_URL / JUDGE0_API_KEY are applied by route.js via setJudge0Config();
// without them the public CE endpoint is used.
async function executeOnJudge0(code, language_id, stdin = '') {
  try {
    const result = await _runJudge0Shared(code, language_id, stdin)
    if (result.error) return result
    // Preserve the legacy shape: status as description string + status_id
    return {
      ...result,
      status: result.status?.description || 'Unknown',
    }
  } catch (execErr) {
    return { error: 'Code execution failed' }
  }
}

// v5.30.57 — OnlineCompiler.io first for the quick python legs: keyed
// 100k runs/month free plan (sympy/numpy verified on python-3.14,
// 30-60ms runs), public Judge0 CE kept behind it (530s as of the live
// audit). Same legacy shape as executeOnJudge0.
async function executeOnOcThenJudge0(code, stdin = '') {
  try {
    const oc = await _runOnlineCompilerShared(code, 71, stdin)
    if (!oc.error) return { ...oc, status: oc.status?.description || 'Unknown' }
  } catch {}
  return executeOnJudge0(code, 71, stdin)
}

// ══════════════════════════════════════════
// TOOL HANDLERS
// ══════════════════════════════════════════

// ── Image provider self-tuning (module-level, mirrors the text chain) ──
// v5.15.3 — whichever image provider last succeeded leads the chain;
// providers that just rate-limited (402) sit out for 90s (Pollinations'
// anonymous window is 45s — retrying sooner is guaranteed waste), other
// failures cool down for 20s. Keeps production latency low without
// re-probing a saturated provider on every request.
let _imageChainOrder = ['cf-workersai', 'siliconflow', 'pollinations-flux', 'pollinations-turbo']
const _imageCooldownUntil = {}
function _imageCooldown(name, ms) {
  _imageCooldownUntil[name] = Date.now() + ms
}
function _imagePromote(name) {
  _imageChainOrder = [name, ..._imageChainOrder.filter(n => n !== name)]
}

const toolHandlers = {
  async web_search(args) {
    try {
      const result = await performSearch(args.query)
      if (!result) return 'Search failed. Respond based on your existing knowledge.'
      return JSON.stringify({
        answer: result.answer,
        results: result.results?.map(r => ({ title: r.title, url: r.url, content: r.content?.slice(0, 500), source: r.source })),
        providers: result.source,
      })
    } catch (err) {
      console.error('[web_search] error:', err?.message || err)
      return 'Search failed due to an error. Respond based on your existing knowledge.'
    }
  },

  async execute_code(args) {
    const sandboxId = args.sandbox_id || 'default'
    const langId = args.language_id

    // ── Try Cloudflare Sandbox first ──
    if (isCloudflareSandboxAvailable()) {
      try {
        const langCommand = LANG_TO_SANDBOX[langId]
        if (!langCommand) throw new Error(`Unsupported language_id: ${langId}`)

        let command
        if (langId === 46) {
          // Bash — run directly
          command = args.code
        } else if (langId === 71) {
          // Python — use -c flag
          command = `python3 -c ${JSON.stringify(args.code)}`
          if (args.stdin) command = `echo ${JSON.stringify(args.stdin)} | ${command}`
        } else if (langId === 63) {
          // Node.js
          command = `node -e ${JSON.stringify(args.code)}`
        } else if (langId === 74) {
          // TypeScript — write to file and run with tsx
          const tsFile = `/workspace/_kivora_exec_${Date.now()}.ts`
          await sandboxWriteFile(sandboxId, tsFile, args.code)
          command = `npx tsx ${tsFile}`
        } else if (langId === 82) {
          // SQL — write to file and run with sqlite3
          const sqlFile = `/workspace/_kivora_exec_${Date.now()}.sql`
          await sandboxWriteFile(sandboxId, sqlFile, args.code)
          command = `sqlite3 :memory: < ${sqlFile}`
        } else if (langId === 62) {
          // Java — write to file, compile, run
          const javaFile = '/workspace/Main.java'
          await sandboxWriteFile(sandboxId, javaFile, args.code)
          command = 'cd /workspace && javac Main.java && java Main'
        } else if (langId === 54) {
          // C++
          const cppFile = '/workspace/_exec.cpp'
          await sandboxWriteFile(sandboxId, cppFile, args.code)
          command = 'cd /workspace && g++ -o _exec _exec.cpp && ./_exec'
        } else if (langId === 50) {
          // C
          const cFile = '/workspace/_exec.c'
          await sandboxWriteFile(sandboxId, cFile, args.code)
          command = 'cd /workspace && gcc -o _exec _exec.c && ./_exec'
        } else if (langId === 60) {
          // Go
          const goFile = '/workspace/_exec.go'
          await sandboxWriteFile(sandboxId, goFile, args.code)
          command = 'cd /workspace && go run _exec.go'
        } else if (langId === 73) {
          // Rust
          const rsFile = '/workspace/_exec.rs'
          await sandboxWriteFile(sandboxId, rsFile, args.code)
          command = 'cd /workspace && rustc _exec.rs -o _exec && ./_exec'
        } else if (langId === 72) {
          // Ruby
          command = `ruby -e ${JSON.stringify(args.code)}`
        } else if (langId === 68) {
          // PHP
          command = `php -r ${JSON.stringify(args.code)}`
        } else {
          throw new Error(`No sandbox mapping for language_id: ${langId}`)
        }

        const result = await sandboxExec(sandboxId, command, 30000)
        return JSON.stringify({
          success: result.success,
          status: result.success ? 'Accepted' : 'Runtime Error',
          exit_code: result.exitCode,
          output: (result.stdout || '') + (result.stderr ? '\n' + result.stderr : '') || '(no output)',
          executor: 'cloudflare-sandbox',
          sandbox_id: sandboxId,
          has_internet: true,
          has_filesystem: true,
        })
      } catch (sandboxErr) {
        console.warn('[execute_code] Sandbox failed, falling back to Judge0:', sandboxErr.message)
        // Fall through to Judge0
      }
    }

    // ── Fallback: fast shared chain (Wandbox 2-6s → Judge0; dedicated
    // JUDGE0_URL flips the order) — see lib/runCode.js ──
    const judge0Url = await getEnvVar('JUDGE0_URL')
    const judge0Key = await getEnvVar('JUDGE0_API_KEY')
    _setJudge0ConfigShared(judge0Url, judge0Key)
    const result = await _runCodeFastShared(args.code, langId, args.stdin, { judge0Url })
    if (result.error) return JSON.stringify({ error: result.error })
    const STATUS_OK = new Set([3, 4])
    const isOk = STATUS_OK.has(result.status?.id)
    let output = ''
    if (result.stdout) output += result.stdout
    if (result.compile_output) output += (output ? '\n' : '') + result.compile_output
    if (result.stderr) output += (output ? '\n' : '') + result.stderr
    if (!output) output = '(no output)'
    return JSON.stringify({ success: isOk, status: result.status?.description || 'Unknown', exit_code: result.exit_code, output, time: result.time, memory: result.memory, executor: result.executor || 'judge0' })
  },

  async read_url(args, ctx) {
    let targetUrl = args.url
    if (targetUrl && !targetUrl.startsWith('http')) targetUrl = 'https://' + targetUrl
    const result = await readUrl(targetUrl, await browserRunCreds(ctx))
    if (!result) return 'Failed to read URL. Respond based on your existing knowledge.'
    return JSON.stringify({ content: result.content, source: result.source })
  },

  async generate_image(args, ctx) {
    const size = args.size || '1024x1024'
    const [w, h] = size.split('x').map(Number)
    const rawPrompt = (args.prompt || '').trim()
    if (!rawPrompt) return 'No prompt provided for image generation.'

    // Enhance prompt for better quality (same logic as /api/image route)
    const hasQualityWords = /professional|high.quality|detailed|4k|8k|ultra|cinematic|studio/i.test(rawPrompt)
    const prompt = hasQualityWords ? rawPrompt : `${rawPrompt}, professional quality, highly detailed, sharp focus, studio lighting`
    const width = Math.min(w, 1024)
    const height = Math.min(h, 1024)

    // v5.16 — provider chain, watermark-free first:
    //   1. CF Workers AI flux-1-schnell (account-keyed via the SAME
    //      CF_API_TOKEN/CF_ACCOUNT_ID the deploy_site tool already uses;
    //      free daily neuron allocation, deterministic, NO watermark)
    //   2. SiliconFlow FLUX.1-schnell  (API-keyed, watermark-free — but the
    //      provisioned key has been observed 401-invalid; still tried when
    //      the user rotates it)
    //   3. Pollinations flux           (free, no key — BUT the anonymous tier
    //      force-stamps a "pollinations.ai" watermark in the bottom-right
    //      corner even with nologo=true, and 1 img / 45s / IP shared across
    //      all CF Pages egress. Last resort: watermarked beats nothing.)
    //   4. Pollinations turbo          (separate render queue, same limits)
    // Protocol note (observed live): Pollinations answers 2xx + JPEG body with
    // real artwork, and 402 + JPEG body with a "Free limit reached" placeholder
    // card — the body is NEVER the artwork on 402. Accept only 2xx with image
    // magic bytes. Failure always returns structured JSON (never a bare string
    // — the fast-path JSON.parse in the chat route crashes on plain text and
    // turns one flaky image call into a request-wide 500).
    const TIMEOUT_MS = 15000
    const isImageBody = (bytes) => {
      if (!bytes || bytes.length < 2000) return false
      if (bytes[0] === 0xFF && bytes[1] === 0xD8) return true // JPEG
      if (bytes[0] === 0x89 && bytes[1] === 0x50) return true // PNG
      if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return true // WEBP/RIFF
      return false
    }
    const toBase64 = (bytes) => {
      const chunkSize = 8192
      let binary = ''
      for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize)
        binary += String.fromCharCode.apply(null, chunk)
      }
      return btoa(binary)
    }

    let lastErr = ''
    const tryWorkersAI = async () => {
      // v5.16 — Cloudflare Workers AI (keyed, watermark-free FLUX.1-schnell).
      // Credentials come from the tool context (the route already resolves
      // them for deploy_site) with a direct env lookup as fallback.
      const cfToken = ctx?.cfApiToken || await getEnvVar('CF_API_TOKEN')
      const cfAccount = ctx?.cfAccountId || await getEnvVar('CF_ACCOUNT_ID')
      if (!cfToken || !cfAccount) { lastErr = 'cf-workersai: no CF_API_TOKEN/CF_ACCOUNT_ID'; return null }
      // ⚠️ flux-1-schnell schema accepts ONLY prompt/steps — width/height are
      // rejected outright ("Additional or unevaluated properties '/width,
      // /height' at '/' not allowed", production-verified 2026-10-23). Output
      // size is model-fixed (1024x1024), no size params exist on this model.
      const cfRes = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfToken}` },
        body: JSON.stringify({ prompt, steps: 4 }),
        signal: AbortSignal.timeout(25000),
      })
      const cfJson = await cfRes.json().catch(() => null)
      if (!cfRes.ok || !cfJson?.success) {
        const detail = String(cfJson?.errors?.[0]?.message || `HTTP ${cfRes.status}`).slice(0, 140)
        lastErr = `cf-workersai: ${detail}`
        console.warn(`[generate_image] ${lastErr}`)
        return null
      }
      const b64 = String(cfJson?.result?.image || '')
      if (!b64 || b64.length < 2000) {
        lastErr = 'cf-workersai: no image in response'
        console.warn(`[generate_image] ${lastErr}`)
        return null
      }
      return b64
    }
    const trySiliconFlow = async () => {
      const sfKey = await getEnvVar('SILICONFLOW_API_KEY')
      if (!sfKey) { lastErr = 'siliconflow: no key'; return null }
      const sfRes = await fetch('https://api.siliconflow.cn/v1/images/generations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sfKey}` },
        body: JSON.stringify({
          model: 'black-forest-labs/FLUX.1-schnell',
          prompt,
          image_size: `${width}x${height}`,
          batch_size: 1,
          response_format: 'b64_json',
        }),
        signal: AbortSignal.timeout(25000),
      })
      if (!sfRes.ok) {
        const errText = await sfRes.text().catch(() => '')
        lastErr = `siliconflow HTTP ${sfRes.status}: ${errText.slice(0, 120)}`
        console.warn(`[generate_image] siliconflow failed — ${lastErr}`)
        return null
      }
      const sfJson = await sfRes.json().catch(() => null)
      const b64 = String(sfJson?.images?.[0]?.url || '').replace(/^data:[^,]*,/, '')
      if (!b64 || b64.length < 2000) {
        lastErr = 'siliconflow: no image in response'
        console.warn(`[generate_image] ${lastErr}`)
        return null
      }
      return b64
    }
    const tryPollinations = async (model) => {
      const imageUrl = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + `?width=${width}&height=${height}&nologo=true&model=${model}`
      const imgRes = await fetch(imageUrl, {
        headers: { 'Accept': 'image/*' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      const bytes = new Uint8Array(await imgRes.arrayBuffer())
      if (imgRes.ok && isImageBody(bytes)) return toBase64(bytes)
      if (imgRes.status === 402) {
        lastErr = `pollinations/${model}: rate-limited (402 placeholder, 1 img/45s/IP)`
        console.warn(`[generate_image] ${lastErr} — moving on`)
      } else {
        const errText = new TextDecoder().decode(bytes.subarray(0, 120))
        lastErr = `pollinations/${model} HTTP ${imgRes.status}: ${errText.slice(0, 120)}`
        console.warn(`[generate_image] ${lastErr}`)
      }
      return null
    }

    // Chain runners — order is self-tuned at module level (winner first,
    // rate-limited providers cooling down)
    const runners = {
      'cf-workersai': tryWorkersAI,
      'siliconflow': trySiliconFlow,
      'pollinations-flux': () => tryPollinations('flux'),
      'pollinations-turbo': () => tryPollinations('turbo'),
    }
    const now = Date.now()
    const activeOrder = _imageChainOrder.filter(name => (_imageCooldownUntil[name] || 0) < now)
    const order = activeOrder.length ? activeOrder : _imageChainOrder
    try {
      for (const name of order) {
        const step = runners[name]
        if (!step) continue
        try {
          const b64 = await step()
          if (b64) {
            _imagePromote(name)
            return JSON.stringify({
              success: true,
              prompt: args.prompt,
              base64: b64,
              source: name === 'cf-workersai' ? 'cf-workersai' : name.startsWith('siliconflow') ? 'siliconflow' : 'pollinations',
              model: name === 'cf-workersai' ? 'flux-1-schnell' : name.startsWith('siliconflow') ? 'FLUX.1-schnell' : name.split('-')[1],
            })
          }
          // null result — cooldown per failure class (set inside the runners' logging)
          _imageCooldown(name, lastErr.includes('rate-limited') ? 90000 : 20000)
        } catch (stepErr) {
          lastErr = `${name}: ${stepErr?.message || stepErr}`
          console.warn(`[generate_image] ${lastErr}`)
          _imageCooldown(name, 20000)
        }
      }
    } catch (err) {
      lastErr = err?.message || String(err)
      console.error(`[generate_image] Fetch error: ${lastErr}`)
    }
    console.error(`[generate_image] all providers failed — ${lastErr}`)
    return JSON.stringify({
      success: false,
      error: 'The image service is busy right now.',
      hint: 'Tell the user briefly that image generation is busy and to try again in a moment. Do NOT output the prompt or a description of the requested image.'
    })
  },

  async get_weather(args) {
    // v5.30.56 — wttr.in is failing (live audit: HTTP 500 ×3 on /format=j1,
    // their long-running infrastructure instability). Primary: OSM Nominatim
    // geocode + met.no locationforecast (both keyless, both verified live).
    // wttr.in is kept as the fallback in case it recovers.
    const tryMetno = async () => {
      const wxHeaders = {
        'Accept': 'application/json',
        'User-Agent': 'KivoraAgent/1.0 (https://kivora.pages.dev; tool: get_weather)',
      }
      const geoRes = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(args.location)}&format=json&limit=1`, {
        headers: wxHeaders, signal: AbortSignal.timeout(8000)
      })
      if (!geoRes.ok) return null
      const geo = (await geoRes.json())[0]
      if (!geo?.lat) return null
      const wxRes = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${Number(geo.lat).toFixed(4)}&lon=${Number(geo.lon).toFixed(4)}`, {
        headers: wxHeaders, signal: AbortSignal.timeout(8000)
      })
      if (!wxRes.ok) return null
      const wx = await wxRes.json()
      const ts = wx.properties?.timeseries || []
      if (!ts.length) return null
      const dir16 = deg => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round((Number(deg) || 0) / 22.5) % 16]
      const byDay = {}
      for (const t of ts) {
        const day = String(t.time).slice(0, 10)
        ;(byDay[day] = byDay[day] || []).push(t)
      }
      const days = Object.keys(byDay).sort().slice(0, 3)
      const cur = ts[0]?.data?.instant?.details || {}
      const curSym = ts[0]?.data?.next_1_hours?.summary?.symbol_code || ts[0]?.data?.next_6_hours?.summary?.symbol_code || 'clear sky'
      const forecast = days.map(day => {
        const temps = byDay[day].map(t => t.data?.instant?.details?.air_temperature).filter(v => v !== undefined)
        const sym = byDay[day].find(t => t.data?.next_6_hours?.summary?.symbol_code)?.data?.next_6_hours?.summary?.symbol_code
        if (!temps.length) return null
        return { date: day, max_temp: Math.max(...temps) + '°C', min_temp: Math.min(...temps) + '°C', condition: String(sym || 'N/A').replace(/_/g, ' ') }
      }).filter(Boolean)
      return JSON.stringify({
        location: String(geo.display_name || args.location).split(',').slice(0, 2).join(', '),
        current: {
          temperature: cur.air_temperature !== undefined ? `${cur.air_temperature}°C (${(cur.air_temperature * 9 / 5 + 32).toFixed(0)}°F)` : 'N/A',
          condition: String(curSym).replace(/_/g, ' '),
          humidity: cur.relative_humidity !== undefined ? cur.relative_humidity + '%' : 'N/A',
          wind: cur.wind_speed !== undefined ? `${(cur.wind_speed * 3.6).toFixed(1)} km/h ${dir16(cur.wind_from_direction)}` : 'N/A',
          pressure: cur.air_pressure_at_sea_level !== undefined ? `${Math.round(cur.air_pressure_at_sea_level)} hPa` : undefined,
        },
        forecast,
        provider: 'met.no',
      })
    }
    const tryWttr = async () => {
      const res = await fetch(`https://wttr.in/${encodeURIComponent(args.location)}?format=j1`, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(8000)
      })
      if (!res.ok) return 'Weather data unavailable for this location.'
      const data = await res.json()
      const current = data.current_condition?.[0]
      const area = data.nearest_area?.[0]
      const forecast = data.weather?.slice(0, 3).map(day => ({
        date: day.date,
        max_temp: day.maxtempC + '°C',
        min_temp: day.mintempC + '°C',
        condition: day.hourly?.[4]?.weatherDesc?.[0]?.value || 'N/A'
      }))
      return JSON.stringify({
        location: area ? `${area.areaName?.[0]?.value}, ${area.country?.[0]?.value}` : args.location,
        current: current ? {
          temperature: current.temp_C + '°C (' + current.temp_F + '°F)',
          feels_like: current.FeelsLikeC + '°C',
          condition: current.weatherDesc?.[0]?.value || 'N/A',
          humidity: current.humidity + '%',
          wind: current.windspeedKmph + ' km/h ' + current.winddir16Point,
          visibility: current.visibility + ' km',
          uv_index: current.uvIndex,
          precipitation: current.precipMM + ' mm'
        } : null,
        forecast
      })
    }
    try {
      const met = await tryMetno()
      if (met) return met
    } catch {}
    try {
      return await tryWttr()
    } catch {
      return 'Weather data unavailable. Please try a different location name.'
    }
  },

  async search_wikipedia(args) {
    const lang = args.lang || 'en'
    // v5.30.56 — Wikimedia blocks UA-less requests (live audit: UA-less →
    // HTTP 403, descriptive UA → 200). Send a descriptive UA on both legs.
    const wikiHeaders = {
      'Accept': 'application/json',
      'User-Agent': 'KivoraAgent/1.0 (https://kivora.pages.dev; tool: search_wikipedia)',
    }
    try {
      const searchRes = await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(args.query)}&format=json&origin=*`, {
        headers: wikiHeaders
      })
      if (!searchRes.ok) return 'Wikipedia search failed.'
      const searchData = await searchRes.json()
      const results = searchData.query?.search?.slice(0, 3)
      if (!results?.length) return 'No Wikipedia results found for this query.'
      const summaries = []
      for (const result of results) {
        try {
          const summaryRes = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(result.title)}`, {
            headers: wikiHeaders
          })
          if (summaryRes.ok) {
            const summary = await summaryRes.json()
            summaries.push({
              title: summary.title,
              extract: summary.extract?.slice(0, 600),
              url: summary.content_urls?.desktop?.page,
              thumbnail: summary.thumbnail?.source
            })
          }
        } catch {}
      }
      if (!summaries.length) {
        return JSON.stringify({ results: results.map(r => ({ title: r.title, snippet: r.snippet?.replace(/<[^>]*>/g, '').slice(0, 300) })) })
      }
      return JSON.stringify({ results: summaries })
    } catch {
      return 'Wikipedia search failed. Try again or use web_search instead.'
    }
  },

  async get_exchange_rate(args) {
    const from = (args.from || 'USD').toUpperCase()
    const to = (args.to || 'EUR').toUpperCase()
    const amount = args.amount || 1
    // v5.30.56 — primary open.er-api.com: keyless, 160+ currencies incl. the
    // African currencies the tool description promises (live audit: the old
    // api.frankfurter.app domain returns 404 — deprecated — and Frankfurter's
    // ECB rate set has no NGN/KES/GHS at all). frankfurter.dev kept as the
    // ECB-precision fallback for its supported pairs.
    try {
      const res = await fetch(`https://open.er-api.com/v6/latest/${from}`, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(10000)
      })
      if (res.ok) {
        const data = await res.json()
        const rate = data.rates?.[to]
        if (data.result === 'success' && rate) {
          return JSON.stringify({ from, to, rate, amount, converted: (amount * rate).toFixed(2), date: String(data.time_last_update_utc || '').slice(0, 16), provider: 'open.er-api.com' })
        }
      }
    } catch {}
    try {
      const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to}`, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(10000)
      })
      if (!res.ok) return `Exchange rate unavailable for ${from} to ${to}. Check currency codes.`
      const data = await res.json()
      const rate = data.rates?.[to]
      if (!rate) return `Exchange rate unavailable for ${from} to ${to}.`
      return JSON.stringify({ from, to, rate, amount, converted: (amount * rate).toFixed(2), date: data.date, provider: 'frankfurter.dev' })
    } catch {
      return 'Exchange rate service unavailable. Try again later.'
    }
  },

  async get_crypto_price(args) {
    const currency = (args.vs_currency || 'usd').toLowerCase()
    // v5.30.56 — keyless fallback: Coinbase spot (live audit: 200 in ~30ms)
    // when CoinGecko rate-limits the shared egress IP (audit saw HTTP 429
    // under repeated runs). Ticker map for the common ids; other ids fall
    // back to their uppercased prefix.
    const coinTicker = { bitcoin: 'BTC', ethereum: 'ETH', solana: 'SOL', dogecoin: 'DOGE', ripple: 'XRP', cardano: 'ADA', binancecoin: 'BNB', litecoin: 'LTC' }
    const coinbaseFallback = async (ids) => {
      const results = []
      for (const id of ids.slice(0, 6)) {
        const ticker = coinTicker[id] || id.replace(/[^a-z0-9]/g, '').slice(0, 5).toUpperCase()
        const cRes = await fetch(`https://api.coinbase.com/v2/prices/${ticker}-${currency.toUpperCase()}/spot`, { signal: AbortSignal.timeout(10000) })
        if (!cRes.ok) continue
        const cData = await cRes.json()
        if (cData.data?.amount) results.push({ id, price: Number(cData.data.amount), provider: 'coinbase-spot' })
      }
      return results.length ? JSON.stringify({ currency: currency.toUpperCase(), results, note: 'via Coinbase spot fallback (CoinGecko rate-limited); market cap/volume unavailable there' }) : null
    }
    try {
      const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(args.ids)}&vs_currencies=${currency}&include_24hr_change=true&include_market_cap=true&include_24hr_vol=true`,
        { headers: { 'Accept': 'application/json' } }
      )
      if (!res.ok) {
        const fb = await coinbaseFallback(String(args.ids || '').split(',').filter(Boolean)).catch(() => null)
        if (fb) return fb
        return 'Crypto price data unavailable. Try again later.'
      }
      const data = await res.json()
      const results = Object.entries(data).map(([id, info]) => ({
        id, price: info[currency], market_cap: info[`${currency}_market_cap`],
        change_24h: info[`${currency}_24h_change`]?.toFixed(2) + '%', volume_24h: info[`${currency}_24h_vol`]
      }))
      return JSON.stringify({ currency: currency.toUpperCase(), results })
    } catch {
      return 'Crypto price service unavailable. Try again later.'
    }
  },

  async calculate_math(args) {
    let code = args.code
    if (!code) {
      code = `import sympy
import numpy as np
from sympy import symbols, integrate, diff, solve, simplify, Rational, sqrt, sin, cos, tan, exp, log, pi, oo

expression = ${JSON.stringify(args.expression)}
try:
    result = eval(expression)
    print(f"Result: {result}")
except:
    try:
        expr = sympy.sympify(expression)
        print(f"Result: {expr}")
        print(f"Simplified: {simplify(expr)}")
    except Exception as e:
        print(f"Error: {e}")
`
    }
    const result = await executeOnOcThenJudge0(code)
    if (result.error) return JSON.stringify({ error: result.error })
    let output = result.stdout || '(no output)'
    if (result.stderr) output += '\n' + result.stderr
    return JSON.stringify({ success: new Set([3, 4]).has(result.status_id), output, expression: args.expression })
  },

  async format_json(args) {
    const code = `import json, sys

data = ${JSON.stringify(args.data)}
input_format = ${JSON.stringify(args.input_format || 'json')}
output_format = ${JSON.stringify(args.output_format || 'json')}

try:
    if input_format == 'json':
        parsed = json.loads(data)
    else:
        parsed = json.loads(data)

    if output_format == 'minified_json':
        print(json.dumps(parsed, separators=(',', ':'), ensure_ascii=False))
    else:
        print(json.dumps(parsed, indent=2, ensure_ascii=False))
except json.JSONDecodeError as e:
    print(f"JSON Error: {e}")
    print("Data appears to be malformed. Showing raw input:")
    print(data[:500])
except Exception as e:
    print(f"Error: {e}")
    print(data[:500])
`
    const result = await executeOnOcThenJudge0(code)
    if (result.error) return JSON.stringify({ error: result.error })
    let output = result.stdout || '(no output)'
    if (result.stderr) output += '\n' + result.stderr
    return output
  },

  async color_palette(args) {
    const count = Math.min(Math.max(args.count || 5, 3), 10)
    const code = `import colorsys, hashlib, json

theme = ${JSON.stringify(args.theme)}
count = ${count}
hash_val = int(hashlib.md5(theme.encode()).hexdigest(), 16)
base_hue = (hash_val % 360) / 360.0
colors = []
for i in range(count):
    hue = (base_hue + i * (1.0 / count)) % 1.0
    sat = 0.5 + (i % 3) * 0.15
    val = 0.6 + (i % 2) * 0.2
    r, g, b = colorsys.hsv_to_rgb(hue, sat, val)
    hex_color = '#{:02x}{:02x}{:02x}'.format(int(r*255), int(g*255), int(b*255))
    colors.append({'hex': hex_color, 'rgb': f'rgb({int(r*255)}, {int(g*255)}, {int(b*255)})', 'hsl': f'hsl({int(hue*360)}, {int(sat*100)}%, {int(val*100)}%)'})

print(json.dumps({'theme': theme, 'colors': colors}, indent=2))
`
    const result = await executeOnOcThenJudge0(code)
    if (result.error) return JSON.stringify({ error: result.error })
    return result.stdout || 'Color palette generation failed.'
  },

  async generate_qr_code(args) {
    if (!args.data) return 'No data provided for QR code. Please specify the text or URL to encode.'
    const size = args.size || 300
    return JSON.stringify({
      qr_url: `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(args.data)}&format=png`,
      data: args.data, size
    })
  },

  async check_website(args) {
    let url = args.url
    if (!url.startsWith('http')) url = 'https://' + url
    const startTime = Date.now()
    try {
      const res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(10000) })
      const responseTime = Date.now() - startTime
      return JSON.stringify({
        url, status: res.status, status_text: res.statusText, response_time_ms: responseTime,
        is_up: res.status < 500, redirect: res.redirected ? res.url : null,
        headers: { server: res.headers.get('server'), content_type: res.headers.get('content-type'), cache_control: res.headers.get('cache-control') }
      })
    } catch (err) {
      return JSON.stringify({ url, is_up: false, error: err.cause?.code || err.message || 'Connection failed', response_time_ms: Date.now() - startTime })
    }
  },

  async web_scrape(args, ctx) {
    let url = args.url
    if (!url.startsWith('http')) url = 'https://' + url
    const result = await readUrl(url, await browserRunCreds(ctx))
    if (!result) return 'Failed to scrape the page. The site may be blocking automated access.'
    return JSON.stringify({ url, content: result.content.slice(0, 12000), selector_hint: args.selector || 'full page', source: result.source })
  },

  async screenshot_page(args, ctx) {
    let url = args.url
    if (!url.startsWith('http')) url = 'https://' + url
    const creds = await browserRunCreds(ctx)
    if (!isBrowserRunConfigured(creds)) {
      return JSON.stringify({ success: false, error: 'Live page screenshots need the Cloudflare Browser Run credentials (CF_API_TOKEN with Browser Run Edit + CF_ACCOUNT_ID), which are not configured yet.' })
    }
    if (!underBudget()) {
      return JSON.stringify({ success: false, error: 'The daily page-rendering budget is used up — screenshots will work again tomorrow (UTC).' })
    }
    const mobile = String(args.viewport || '').toLowerCase() === 'mobile'
    const shot = await browserRunScreenshot(url, creds, {
      fullPage: !!args.full_page,
      viewport: mobile ? { width: 390, height: 844, deviceScaleFactor: 2 } : { width: 1440, height: 900, deviceScaleFactor: 1 },
    })
    if (!shot.ok) {
      return JSON.stringify({
        success: false,
        error: shot.error === 'budget_exhausted'
          ? 'The daily page-rendering budget is used up — try again tomorrow.'
          : shot.error === 'timeout'
            ? 'The page took too long to render — try again in a moment.'
            : 'The screenshot service did not return an image — the site may be blocking automated access.',
      })
    }
    return JSON.stringify({
      success: true,
      url,
      base64: shot.b64,
      title: shot.title,
      teaser: (shot.markdown || '').slice(0, 1200),
      source: 'browser-run',
      model: 'kitesurf',
      prompt: `Screenshot of ${url}`,
    })
  },

  async search_news(args) {
    const keys = await getApiKeys()
    try {
      if (keys.NEWSAPI_KEY) {
        const res = await fetch(`https://newsapi.org/v2/everything?q=${encodeURIComponent(args.query)}&language=en&sortBy=publishedAt&pageSize=6&apiKey=${keys.NEWSAPI_KEY}`)
        if (res.ok) {
          const data = await res.json()
          if (data.articles?.length) {
            return JSON.stringify({ articles: data.articles.map(a => ({ title: a.title, source: a.source?.name, url: a.url, published_at: a.publishedAt, description: a.description?.slice(0, 300) })), source: 'newsapi' })
          }
        }
      }
    } catch {}
    try {
      if (keys.NEWSDATA_KEY) {
        const res = await fetch(`https://newsdata.io/api/1/news?apikey=${keys.NEWSDATA_KEY}&q=${encodeURIComponent(args.query)}&language=en`)
        if (res.ok) {
          const data = await res.json()
          if (data.results?.length) {
            return JSON.stringify({ articles: data.results.slice(0, 6).map(a => ({ title: a.title, source: a.source_id, url: a.link, published_at: a.pubDate, description: a.description?.slice(0, 300) })), source: 'newsdata' })
          }
        }
      }
    } catch {}
    // v5.30.56 — keyless fallback: Google News RSS (live audit: 100+ items
    // per query) so the tool answers even with both API keys absent.
    try {
      const res = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(args.query)}&hl=en-US&gl=US&ceid=US:en`, { signal: AbortSignal.timeout(12000) })
      if (res.ok) {
        const xml = await res.text()
        const items = [...xml.matchAll(/<item>[\s\S]*?<\/item>/g)].slice(0, 6).map(item => ({
          title: (item[0].match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1] || '',
          source: (item[0].match(/<source[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/source>/) || [])[1] || 'Google News',
          url: (item[0].match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '',
          published_at: (item[0].match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '',
          description: ((item[0].match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/) || [])[1] || '').replace(/<[^>]*>/g, '').slice(0, 300),
        })).filter(a => a.title && a.url)
        if (items.length) return JSON.stringify({ articles: items, source: 'google-news-rss' })
      }
    } catch {}
    return 'No news results found. Try a different query or use web_search.'
  },

  async get_stock_price(args) {
    const keys = await getApiKeys()
    const symbol = args.symbol.toUpperCase()
    const funcType = args.function_type || 'quote'
    // v5.30.56 — keyless fallback: Yahoo Finance chart API (live audit:
    // AAPL regularMarketPrice served with a UA; no key). Covers quote and
    // time_series when AlphaVantage is unconfigured or rate-limited
    // (overview data has no keyless equivalent).
    const yahooFallback = async () => {
      const yres = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1mo`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KivoraAgent/1.0; +https://kivora.pages.dev)' },
        signal: AbortSignal.timeout(12000)
      })
      if (!yres.ok) return null
      const ydata = await yres.json()
      const r = ydata?.chart?.result?.[0]
      const m = r?.meta
      if (!m?.regularMarketPrice) return null
      if (funcType === 'time_series') {
        const stamps = r.timestamp || []
        const q = r.indicators?.quote?.[0] || {}
        return JSON.stringify({ symbol, provider: 'yahoo-finance', time_series: stamps.slice(-7).map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), open: q.open?.[i], high: q.high?.[i], low: q.low?.[i], close: q.close?.[i], volume: q.volume?.[i] })) })
      }
      return JSON.stringify({ symbol, provider: 'yahoo-finance', price: String(m.regularMarketPrice), change: m.previousClose ? (m.regularMarketPrice - m.previousClose).toFixed(2) : undefined, change_percent: m.previousClose ? (((m.regularMarketPrice - m.previousClose) / m.previousClose) * 100).toFixed(2) + '%' : undefined, previous_close: m.previousClose, currency: m.currency, exchange: m.fullExchangeName, latest_day: m.regularMarketTime ? new Date(m.regularMarketTime * 1000).toISOString().slice(0, 10) : undefined })
    }
    try {
      if (!keys.ALPHAVANTAGE_KEY) {
        const y = await yahooFallback().catch(() => null)
        if (y) return y
        return 'Stock data not configured.'
      }
      let url
      if (funcType === 'overview') url = `https://www.alphavantage.co/query?function=OVERVIEW&symbol=${encodeURIComponent(symbol)}&apikey=${keys.ALPHAVANTAGE_KEY}`
      else if (funcType === 'time_series') url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(symbol)}&outputsize=compact&apikey=${keys.ALPHAVANTAGE_KEY}`
      else url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${encodeURIComponent(symbol)}&apikey=${keys.ALPHAVANTAGE_KEY}`

      const res = await fetch(url)
      if (!res.ok) {
        const y = await yahooFallback().catch(() => null)
        if (y) return y
        return 'Stock data unavailable. Try again later.'
      }
      const data = await res.json()
      if (data['Note'] || data['Information']) {
        const y = await yahooFallback().catch(() => null)
        if (y) return y
        return JSON.stringify({ error: 'API rate limit reached. Try again in a minute.', symbol })
      }

      if (funcType === 'quote') {
        const q = data['Global Quote']
        if (!q || !Object.keys(q).length) return `No stock data found for: ${symbol}`
        return JSON.stringify({ symbol, price: q['05. price'], change: q['09. change'], change_percent: q['10. change percent'], open: q['02. open'], high: q['03. high'], low: q['04. low'], volume: q['06. volume'], previous_close: q['08. previous close'], latest_day: q['07. latest trading day'] })
      } else if (funcType === 'overview') {
        if (!data.Symbol) return `No company overview found for: ${symbol}`
        return JSON.stringify({ symbol: data.Symbol, name: data.Name, description: data.Description?.slice(0, 500), exchange: data.Exchange, currency: data.Currency, country: data.Country, sector: data.Sector, industry: data.Industry, market_cap: data.MarketCapitalization, pe_ratio: data.PERatio, dividend_yield: data.DividendYield, eps: data.EPS, revenue: data.RevenueTTM, profit_margin: data.ProfitMargin, analyst_target: data.AnalystTargetPrice })
      } else {
        const ts = data['Time Series (Daily)']
        if (!ts) return `No historical data found for: ${symbol}`
        return JSON.stringify({ symbol, time_series: Object.entries(ts).slice(0, 7).map(([date, info]) => ({ date, open: info['1. open'], high: info['2. high'], low: info['3. low'], close: info['4. close'], volume: info['5. volume'] })) })
      }
    } catch {
      return 'Stock data service unavailable. Try again later.'
    }
  },

  async search_images(args) {
    const keys = await getApiKeys()
    const count = Math.min(args.count || 6, 20)
    try {
      if (!keys.PIXABAY_KEY) {
        // v5.30.56 — keyless fallback: Openverse CC-image search (live audit:
        // 240 hits for "cat") instead of failing when the key is absent.
        const ores = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(args.query)}&page_size=${count}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(12000)
        })
        if (ores.ok) {
          const odata = await ores.json()
          if (odata.results?.length) {
            return JSON.stringify({ query: args.query, count: odata.results.length, provider: 'openverse-cc', images: odata.results.map(h => ({ preview_url: h.thumbnail, image_url: h.url, full_url: h.url, width: h.width, height: h.height, tags: (h.tags || []).map(t => t.name).join(', ').slice(0, 120), license: h.license, page_url: h.foreign_landing_url })) })
          }
        }
        return 'Image search not configured.'
      }
      const res = await fetch(`https://pixabay.com/api/?key=${keys.PIXABAY_KEY}&q=${encodeURIComponent(args.query)}&per_page=${count}&image_type=photo&safesearch=true`)
      if (!res.ok) return 'Image search unavailable. Try again later.'
      const data = await res.json()
      if (!data.hits?.length) return 'No images found for this query.'
      return JSON.stringify({ query: args.query, count: data.hits.length, images: data.hits.map(h => ({ preview_url: h.previewURL, image_url: h.webformatURL, full_url: h.largeImageURL, width: h.webformatWidth, height: h.webformatHeight, tags: h.tags, user: h.user, page_url: h.pageURL })) })
    } catch {
      return 'Image search service unavailable. Try again later.'
    }
  },

  async translate_text(args) {
    const from = args.from || 'auto'
    const langPair = from === 'auto' ? args.to : `${from}|${args.to}`
    try {
      const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(args.text)}&langpair=${langPair}`)
      // v5.30.56 — MyMemory rate-limits datacenter IPs (live audit: HTTP 429
      // on repeated tries — shared-IP quota). Google's gtx endpoint is the
      // fallback (unofficial but long-stable; audit-verified en→fr).
      if (!res.ok) {
        const gres = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${args.to}&dt=t&q=${encodeURIComponent(args.text)}`, { signal: AbortSignal.timeout(12000) })
        if (gres.ok) {
          const g = await gres.json()
          const translated = Array.isArray(g?.[0]) ? g[0].map(seg => seg?.[0] || '').join('') : null
          if (translated) return JSON.stringify({ original: args.text, translated, from: g?.[2] || from, to: args.to, provider: 'google-translate-gtx' })
        }
        return 'Translation service unavailable.'
      }
      const data = await res.json()
      if (data.responseStatus === 200 && data.responseData) {
        return JSON.stringify({ original: args.text, translated: data.responseData.translatedText, from: from === 'auto' ? data.responseData.detectedLanguage || 'auto' : from, to: args.to, confidence: data.responseData.match?.replace('%', '') })
      }
      return 'Translation failed. Check language codes or try shorter text.'
    } catch {
      return 'Translation service unavailable. Try again later.'
    }
  },

  async search_past_chats(args, { supabaseAdmin, userId }) {
    if (!supabaseAdmin || !userId) return 'Chat history search requires authentication.'
    try {
      const { data: sessions } = await supabaseAdmin
        .from('chat_sessions')
        .select('id, messages, updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(20)
      if (!sessions?.length) return 'No past conversations found.'
      const query = args.query.toLowerCase()
      const limit = args.limit || 3
      const matches = []
      for (const session of sessions) {
        const msgs = session.messages || []
        for (const msg of msgs) {
          if (msg.content?.toLowerCase().includes(query)) {
            matches.push({ session_id: session.id, date: session.updated_at, role: msg.role, preview: msg.content.slice(0, 200) })
            if (matches.length >= limit) break
          }
        }
        if (matches.length >= limit) break
      }
      if (!matches.length) return `No past conversations matching "${args.query}".`
      return JSON.stringify({ query: args.query, results: matches })
    } catch {
      return 'Failed to search past chats. Try again later.'
    }
  },

  async generate_map(args) {
    if (!args.locations) return 'No locations provided. Please specify locations separated by semicolons.'
    const locations = args.locations.split(/[;,]/).map(l => l.trim()).filter(Boolean)
    if (!locations.length) return 'No valid locations found. Please specify at least one location.'
    const title = args.title || 'Location Map'
    return JSON.stringify({ title, locations: locations.map(loc => ({ name: loc, query: encodeURIComponent(loc) })), instructions: 'Generate an HTML artifact with Leaflet + OpenStreetMap showing these locations.' })
  },

  // ── 21. SANDBOX EXEC ──
  async sandbox_exec(args, ctx) {
    const sandboxId = args.sandbox_id || 'default'
    const timeout = Math.min(args.timeout || 30000, 120000)

    // 1. Try Daytona first (real shell, persistent, sub-90ms cold start)
    if (await isDaytonaAvailable()) {
      try {
        const daytona = await import('@/lib/daytona')
        const result = await daytona.execCommand(sandboxId, args.command, {
          timeout: Math.ceil(timeout / 1000),
        })
        if (result.success) {
          return JSON.stringify({
            success: true,
            exit_code: result.exitCode,
            output: result.output || '(no output)',
            sandbox_id: sandboxId,
            executor: 'daytona',
          })
        }
        // Daytona failed — fall through to Docker
      } catch {
        // Daytona error — fall through
      }
    }

    // 2. Try Docker Sandbox (self-hosted)
    if (await isDockerAvailable()) {
      try {
        const dockerSandbox = await import('@/lib/dockerSandbox')
        const result = await dockerSandbox.execCommand(sandboxId, args.command, {
          timeout: Math.ceil(timeout / 1000),
        })
        if (result.success) {
          return JSON.stringify({
            success: true,
            exit_code: result.exitCode,
            output: result.output || '(no output)',
            sandbox_id: sandboxId,
            executor: 'docker',
          })
        }
        // Docker failed — fall through to Cloudflare Sandbox
      } catch {
        // Docker error — fall through
      }
    }

    // 3. Try Cloudflare Sandbox
    if (isCloudflareSandboxAvailable()) {
      try {
        const result = await sandboxExec(sandboxId, args.command, timeout)
        return JSON.stringify({
          success: result.success,
          exit_code: result.exitCode,
          output: result.output || (result.stdout || '') + (result.stderr ? '\n' + result.stderr : '') || '(no output)',
          sandbox_id: sandboxId,
          executor: 'cloudflare-sandbox',
        })
      } catch (err) {
        return JSON.stringify({ error: `Sandbox exec failed: ${err.message}` })
      }
    }

    // 4. No real sandbox — run on Judge0 bash WITH the persistent Kivora
    //    Workspace staged in (and new files auto-captured back). This is
    //    the fix for "no file system to save executed files": the
    //    terminal now has a real, per-user, cross-session workspace.
    //    Anonymous users get the plain Judge0 fallback (ephemeral, as before).
    if (ctx?.supabaseAdmin && ctx?.userId) {
      const ws = normalizeWorkspace(sandboxId) || 'default'
      try {
        // stage: current workspace files ride along into the run
        const listed = await vfsList(ctx.supabaseAdmin, ctx.userId, ws)
        const stageable = (listed.files || [])
          .filter((f) => f.size <= 96 * 1024)
          .slice(0, 60)
        const staged = []
        for (const f of stageable) {
          const r = await vfsRead(ctx.supabaseAdmin, ctx.userId, ws, f.path)
          if (!r.ok) continue
          try {
            const b64 = r.isBase64 ? r.content : Buffer.from(r.content, 'utf8').toString('base64')
            if (b64.length <= 160 * 1024) staged.push({ path: f.path, b64 })
          } catch {}
        }
        const script = buildWorkspaceScript(args.command, staged)
        const result = await _runCodeFastShared(script, 46, '', {})
        const parsed = parseCapturedOutput(result.stdout || '')
        // auto-save captured files into the workspace
        const saved = []
        for (const f of parsed.files.slice(0, 12)) {
          const w = await vfsWrite(ctx.supabaseAdmin, ctx.userId, ws, f.path, f.b64, { isBase64: true })
          if (w.ok) saved.push({ path: w.path, size: w.size })
        }
        let output = parsed.output
        if (result.stderr && !output) output = result.stderr
        if (!output) output = '(no output)'
        return JSON.stringify({
          success: new Set([3, 4]).has(result.status?.id),
          exit_code: parsed.exitCode ?? result.exit_code,
          output,
          workspace: ws,
          ...(saved.length ? { saved_files: saved, saved_note: `Auto-saved to the user's persistent workspace: ${saved.map((f) => `${f.path} (${formatBytes(f.size)})`).join(', ')}. These files persist across sessions.` } : {}),
          executor: 'judge0-vfs',
        })
      } catch (err) {
        // workspace path failed — degrade to the plain ephemeral fallback
      }
    }

    // 4b. Fallback: fast chain with Bash (Wandbox first — see lib/runCode.js)
    const result = await _runCodeFastShared(args.command, 46, '', {})
    if (result.error) return JSON.stringify({ error: result.error })
    const isOk = new Set([3, 4]).has(result.status?.id)
    let output = ''
    if (result.stdout) output += result.stdout
    if (result.compile_output) output += (output ? '\n' : '') + result.compile_output
    if (result.stderr) output += (output ? '\n' : '') + result.stderr
    if (!output) output = '(no output)'
    return JSON.stringify({ success: isOk, exit_code: result.exit_code, output, executor: `${result.executor || 'judge0'}-fallback` })
  },

  // ── 22. SANDBOX FILE ──
  async sandbox_file(args, ctx) {
    const sandboxId = args.sandbox_id || 'default'
    const action = args.action
    const path = args.path

    // 1. Try Daytona first
    if (await isDaytonaAvailable()) {
      try {
        const daytona = await import('@/lib/daytona')

        if (action === 'write') {
          if (!args.content && args.content !== '') return JSON.stringify({ error: 'content is required for write action' })
          const result = await daytona.writeFile(sandboxId, path, args.content)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'write', path, sandbox_id: sandboxId, executor: 'daytona' })
          }
          // Daytona failed — fall through
        }

        if (action === 'read') {
          const result = await daytona.readFile(sandboxId, path)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'read', path, content: result.content, sandbox_id: sandboxId, executor: 'daytona' })
          }
          // Daytona failed — fall through
        }

        if (action === 'ls') {
          const result = await daytona.listFiles(sandboxId, path)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'ls', path, files: result.files, sandbox_id: sandboxId, executor: 'daytona' })
          }
          // Daytona failed — fall through
        }

        if (action === 'mkdir') {
          const result = await daytona.createFolder(sandboxId, path)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'mkdir', path, sandbox_id: sandboxId, executor: 'daytona' })
          }
          // Daytona failed — fall through
        }

        if (action === 'rm') {
          // Daytona doesn't have a direct rm — use shell command
          const result = await daytona.execCommand(sandboxId, `rm -rf ${path}`)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'rm', path, sandbox_id: sandboxId, executor: 'daytona' })
          }
          // Daytona failed — fall through
        }

        if (!['write', 'read', 'ls', 'mkdir', 'rm'].includes(action)) {
          return JSON.stringify({ error: `Unknown action: ${action}` })
        }
      } catch {
        // Daytona error — fall through to Docker
      }
    }

    // 2. Try Docker Sandbox (self-hosted)
    if (await isDockerAvailable()) {
      try {
        const dockerSandbox = await import('@/lib/dockerSandbox')

        if (action === 'write') {
          if (!args.content && args.content !== '') return JSON.stringify({ error: 'content is required for write action' })
          const result = await dockerSandbox.writeFile(sandboxId, path, args.content)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'write', path, sandbox_id: sandboxId, executor: 'docker' })
          }
        }

        if (action === 'read') {
          const result = await dockerSandbox.readFile(sandboxId, path)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'read', path, content: result.content, sandbox_id: sandboxId, executor: 'docker' })
          }
        }

        if (action === 'ls') {
          const result = await dockerSandbox.listFiles(sandboxId, path)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'ls', path, files: result.files, sandbox_id: sandboxId, executor: 'docker' })
          }
        }

        if (action === 'mkdir') {
          const result = await dockerSandbox.createFolder(sandboxId, path)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'mkdir', path, sandbox_id: sandboxId, executor: 'docker' })
          }
        }

        if (action === 'rm') {
          const result = await dockerSandbox.execCommand(sandboxId, `rm -rf ${path}`)
          if (result.success) {
            return JSON.stringify({ success: true, action: 'rm', path, sandbox_id: sandboxId, executor: 'docker' })
          }
        }

        if (!['write', 'read', 'ls', 'mkdir', 'rm'].includes(action)) {
          return JSON.stringify({ error: `Unknown action: ${action}` })
        }
      } catch {
        // Docker error — fall through to Cloudflare Sandbox
      }
    }

    // 3. Try Cloudflare Sandbox
    if (isCloudflareSandboxAvailable()) {
      try {
        if (action === 'write') {
          if (!args.content && args.content !== '') return JSON.stringify({ error: 'content is required for write action' })
          await sandboxWriteFile(sandboxId, path, args.content)
          return JSON.stringify({ success: true, action: 'write', path, sandbox_id: sandboxId, download_available: true })
        }

        if (action === 'read') {
          const result = await sandboxReadFile(sandboxId, path)
          return JSON.stringify({ success: true, action: 'read', path, content: result.content, sandbox_id: sandboxId })
        }

        if (action === 'ls') {
          const url = `${SANDBOX_URL}/files/ls?sandbox_id=${encodeURIComponent(sandboxId)}`
          const res = await fetch(url, { method: 'POST', headers: getSandboxHeaders(), body: JSON.stringify({ path }) })
          if (!res.ok) throw new Error(`Sandbox ls failed: ${res.status}`)
          const data = await res.json()
          return JSON.stringify({ success: true, action: 'ls', path, files: data.files, sandbox_id: sandboxId })
        }

        if (action === 'mkdir') {
          await sandboxWriteFile(sandboxId, path, '')
          return JSON.stringify({ success: true, action: 'mkdir', path, sandbox_id: sandboxId })
        }

        if (action === 'rm') {
          const url = `${SANDBOX_URL}/files/rm?sandbox_id=${encodeURIComponent(sandboxId)}`
          const res = await fetch(url, { method: 'POST', headers: getSandboxHeaders(), body: JSON.stringify({ path }) })
          if (!res.ok) throw new Error(`Sandbox rm failed: ${res.status}`)
          return JSON.stringify({ success: true, action: 'rm', path, sandbox_id: sandboxId })
        }

        return JSON.stringify({ error: `Unknown action: ${action}` })
      } catch (err) {
        return JSON.stringify({ error: `Sandbox file operation failed: ${err.message}` })
      }
    }

    // 4. No real sandbox — the persistent Kivora Workspace (Supabase-backed)
    //    IS the file system: read/write/ls/mkdir/rm survive across sessions.
    if (ctx?.supabaseAdmin && ctx?.userId) {
      const admin = ctx.supabaseAdmin
      const uid = ctx.userId
      if (action === 'write') {
        if (!args.content && args.content !== '') return JSON.stringify({ error: 'content is required for write action' })
        const r = await vfsWrite(admin, uid, sandboxId, path, args.content)
        if (!r.ok) return JSON.stringify({ error: r.reason, detail: r.detail || '' })
        return JSON.stringify({ success: true, action: 'write', path: r.path, workspace: r.workspace, size: r.size, persisted: true, sandbox_id: sandboxId, executor: 'kivora-vfs' })
      }
      if (action === 'read') {
        const r = await vfsRead(admin, uid, sandboxId, path)
        if (!r.ok) return JSON.stringify({ error: r.reason === 'not_found' ? `File not found: ${path}` : r.reason, detail: r.detail || '' })
        return JSON.stringify({ success: true, action: 'read', path: r.path, content: r.content, isBase64: r.isBase64 || false, size: r.size, persisted: true, sandbox_id: sandboxId, executor: 'kivora-vfs' })
      }
      if (action === 'ls') {
        const r = await vfsList(admin, uid, sandboxId, path || '')
        if (!r.ok) return JSON.stringify({ error: r.reason, detail: r.detail || '' })
        return JSON.stringify({ success: true, action: 'ls', path, files: r.files.map((f) => ({ path: f.path, size: f.size, size_human: formatBytes(f.size), updated_at: f.updated_at })), workspace: r.workspace, sandbox_id: sandboxId, executor: 'kivora-vfs' })
      }
      if (action === 'mkdir') {
        // directories are implicit in the VFS — creating a marker keeps the API shape
        const r = await vfsWrite(admin, uid, sandboxId, `${path.replace(/\/+$/, '')}/.keep`, '')
        if (!r.ok) return JSON.stringify({ error: r.reason, detail: r.detail || '' })
        return JSON.stringify({ success: true, action: 'mkdir', path, persisted: true, sandbox_id: sandboxId, executor: 'kivora-vfs' })
      }
      if (action === 'rm') {
        const r = await vfsDelete(admin, uid, sandboxId, path)
        if (!r.ok) return JSON.stringify({ error: r.reason === 'not_found' ? `File not found: ${path}` : r.reason, detail: r.detail || '' })
        return JSON.stringify({ success: true, action: 'rm', path, persisted: true, sandbox_id: sandboxId, executor: 'kivora-vfs' })
      }
      return JSON.stringify({ error: `Unknown action: ${action}` })
    }

    // 5. Anonymous / no database — be honest about the boundary
    return JSON.stringify({
      error: 'workspace_unavailable',
      detail: 'Sign in to save files to your persistent workspace. Files created inside one-off runs cannot be kept otherwise.',
      sign_in_required: true,
    })
  },

  // ── 23. SANDBOX GIT ──
  async sandbox_git(args, ctx) {
    const sandboxId = args.sandbox_id || 'default'
    const repoUrl = args.url
    const branch = args.branch
    const targetDir = args.target_dir || repoUrl.split('/').pop()?.replace('.git', '') || 'repo'

    // 1. PERSISTENT WORKSPACE FIRST (v5.29 reorder): clone into the user's
    //    workspace via a tarball snapshot (GitHub codeload / GitLab archive,
    //    gunzip + pure-JS tar parse). This path runs BEFORE the sandbox
    //    providers because it is strictly better for the user: files land in
    //    the persistent workspace instead of an ephemeral sandbox, and the
    //    prod sandbox's `git clone` was failing with "Permission denied"
    //    (/workspace not writable) — that intercepted error was the reported
    //    "permission issue" that emptied the file tab. Anonymous users (no
    //    ctx) fall through to the provider attempts below.
    if (ctx?.supabaseAdmin && ctx?.userId) {
      const info = parseRepoInput(repoUrl)
      if (!info.ok) {
        return JSON.stringify({ success: false, error: 'unsupported_repo_url', detail: repoUrlError(info), url: repoUrl })
      }
      const ws = normalizeWorkspace(sandboxId) || 'default'
      const dir = asciiSafePath(String(targetDir).slice(0, 60).replace(/[\\/]+/g, '-')).path || 'repo'
      const started = Date.now()
      try {
        // default-branch probes when the URL carries no ref:
        // GitLab → projects API; GitHub → repos API (codeload's bare
        // /tar.gz form 404s for many repos, so main/master are also tried)
        let ref = branch || info.ref || null
        if (info.kind === 'gitlab' && !ref) {
          try {
            const pr = await fetch(gitlabProjectApi(info), { headers: { 'user-agent': CLONE_UA, accept: 'application/json' } })
            if (pr.ok) {
              const d = await pr.json()
              if (d?.default_branch) ref = d.default_branch
            }
          } catch {}
          if (!ref) ref = 'main'
        }
        if (info.kind === 'github' && !ref) {
          try {
            const pr = await fetch(`https://api.github.com/repos/${encodeURIComponent(info.owner)}/${encodeURIComponent(info.repo)}`, { headers: { 'user-agent': CLONE_UA, accept: 'application/vnd.github+json' } })
            if (pr.ok) {
              const d = await pr.json()
              if (d?.default_branch) ref = d.default_branch
            }
          } catch {}
        }

        // download the tarball, trying ref-form then default-branch form
        const urls = tarballUrls(info, ref)
        let res = null
        let lastStatus = 0
        for (const u of urls) {
          try {
            const r = await fetch(u, { headers: { 'user-agent': CLONE_UA, accept: 'application/x-gzip' } })
            if (r.ok && r.body) {
              res = r
              break
            }
            lastStatus = r.status
            try { await r.body?.cancel() } catch {}
          } catch (e) {
            lastStatus = -1
          }
        }
        if (!res) {
          const hint = lastStatus === 404
            ? 'Repository, branch or tag not found (private repos are unreachable without credentials).'
            : `Tarball download failed (HTTP ${lastStatus || 'network'}).`
          return JSON.stringify({ success: false, error: 'clone_failed', status: lastStatus, detail: hint, url: repoUrl })
        }

        const gz = await gunzip(res.body, CLONE_LIMITS.MAX_GZIP_BYTES)
        const parsed = parseTar(gz)
        const stripped = stripCommonRoot(parsed.files)
        let entries = stripped.files
        // optional sub-directory clone: /tree/<ref>/<sub/dir>
        if (info.subpath) {
          const norm = asciiSafePath(info.subpath).path.replace(/\/+$/, '')
          entries = entries.filter((e) => e.path === norm || e.path.startsWith(`${norm}/`))
          if (!entries.length) {
            return JSON.stringify({ success: false, error: 'subpath_not_found', detail: `No files under "${info.subpath}" in this snapshot.`, url: repoUrl })
          }
        }

        // sanitize names onto the VFS charset, dedupe collisions
        const seen = new Set()
        const plan = []
        let renamedCount = 0
        for (const e of entries) {
          if (!e.path) continue
          const sp = asciiSafePath(e.path)
          let p = sp.path
          if (seen.has(p)) {
            const dot = p.lastIndexOf('.')
            const stem = dot > 0 ? p.slice(0, dot) : p
            const ext = dot > 0 ? p.slice(dot) : ''
            let k = 2
            while (seen.has(`${stem}~${k}${ext}`)) k++
            p = `${stem}~${k}${ext}`
          }
          seen.add(p)
          if (sp.renamed) renamedCount++
          plan.push({ path: p, bytes: e.bytes })
        }

        // batch-friendly quota: one count query, incremented locally
        let used = 0
        try {
          const pre = await ctx.supabaseAdmin.from('agent_files').select('id', { count: 'exact', head: true }).eq('user_id', ctx.userId)
          used = pre.count || 0
        } catch {}

        const saved = []
        const failed = []
        let quotaHit = false
        for (const f of plan) {
          if (quotaHit) {
            failed.push({ path: f.path, reason: 'quota' })
            continue
          }
          const b64 = bytesToB64(f.bytes)
          const w = await vfsWrite(ctx.supabaseAdmin, ctx.userId, ws, `${dir}/${f.path}`, b64, { isBase64: true, fileCount: used })
          if (w.ok) {
            saved.push({ path: w.path, size: w.size })
            used++
          } else {
            failed.push({ path: f.path, reason: w.reason })
            if (w.reason === 'quota') quotaHit = true
          }
        }

        const totalBytes = saved.reduce((a, f) => a + f.size, 0)
        if (!saved.length) {
          const reasons = [...new Set(failed.map((f) => f.reason))].join(', ') || 'empty archive'
          return JSON.stringify({ success: false, error: 'nothing_saved', detail: `No files landed in the workspace (${reasons}).`, workspace: ws, url: repoUrl })
        }
        const reasons = [...new Set(failed.map((f) => f.reason))]
        return JSON.stringify({
          success: true,
          url: repoUrl,
          branch: ref || 'default',
          target: `${dir}/`,
          workspace: ws,
          files_saved: saved.length,
          total_bytes: totalBytes,
          ...(failed.length ? { skipped: failed.slice(0, 12), skipped_note: `${failed.length} file(s) not saved — reasons: ${reasons.join(', ')}.` } : {}),
          ...(renamedCount ? { renamed_note: `${renamedCount} path(s) had characters outside the workspace charset and were renamed with '_'.` } : {}),
          ...(parsed.truncated ? { truncated_note: `Snapshot capped at ${CLONE_LIMITS.MAX_FILES} files / ${formatBytes(CLONE_LIMITS.MAX_TOTAL_BYTES)} — clone a sub-path (github.com/<o>/<r>/tree/<ref>/<dir>) for the rest.` } : {}),
          tree: saved.slice(0, CLONE_LIMITS.TREE_PREVIEW).map((f) => f.path),
          staging_note: `Files ≤96 KB are auto-staged into the next sandbox_exec run in workspace "${ws}".`,
          executor: 'kivora-workspace',
          ms: Date.now() - started,
        })
      } catch (err) {
        const msg = String(err?.message || '')
        return JSON.stringify({
          success: false,
          error: msg.includes('decompressed_too_large') ? 'archive_too_large' : 'clone_failed',
          detail: msg.includes('decompressed_too_large')
            ? `Snapshot exceeds the ${formatBytes(CLONE_LIMITS.MAX_TOTAL_BYTES)} workspace cap — clone a sub-path or a lighter repo.`
            : msg.slice(0, 200),
          url: repoUrl,
        })
      }
    }

    // 1. Try Daytona first
    if (await isDaytonaAvailable()) {
      try {
        const daytona = await import('@/lib/daytona')
        const result = await daytona.gitClone(sandboxId, repoUrl, { branch, targetDir })
        if (result.success) {
          return JSON.stringify({ success: true, url: repoUrl, target: `workspace/${targetDir}`, output: result.output, sandbox_id: sandboxId, executor: 'daytona' })
        }
        // Daytona failed — fall through to Docker
      } catch {
        // Daytona error — fall through
      }
    }

    // 2. Try Docker Sandbox (self-hosted)
    if (await isDockerAvailable()) {
      try {
        const dockerSandbox = await import('@/lib/dockerSandbox')
        const result = await dockerSandbox.gitClone(sandboxId, repoUrl, { branch, targetDir: `/workspace/${targetDir}` })
        if (result.success) {
          return JSON.stringify({ success: true, url: repoUrl, target: `/workspace/${targetDir}`, output: result.output, sandbox_id: sandboxId, executor: 'docker' })
        }
        // Docker failed — fall through
      } catch {
        // Docker error — fall through
      }
    }

    // 3. Try Cloudflare Sandbox
    if (isCloudflareSandboxAvailable()) {
      try {
        const branchArg = branch ? ` --branch ${branch}` : ''
        const result = await sandboxExec(sandboxId, `git clone --depth 1${branchArg} ${repoUrl} /workspace/${targetDir}`, 60000)
        if (result.success) {
          return JSON.stringify({ success: true, url: repoUrl, target: `/workspace/${targetDir}`, output: result.output || result.stdout, sandbox_id: sandboxId })
        }
        return JSON.stringify({ success: false, error: result.stderr || result.output, url: repoUrl })
      } catch (err) {
        return JSON.stringify({ error: `Git clone failed: ${err.message}` })
      }
    }
    // 5. Anonymous / no database — honest boundary (no sandbox provider is
    //    configured on this deployment and there is no workspace to clone into)
    return JSON.stringify({
      error: 'workspace_unavailable',
      detail: 'Git clone needs a sandbox provider or a signed-in workspace, and no provider is configured here. Sign in so repositories land in your persistent workspace and survive across sessions.',
      sign_in_required: true,
    })
  },

  // ── 24. GENERATE DOWNLOADABLE ──
  async generate_downloadable(args, ctx) {
    const filename = args.filename
    const content = args.content

    // If sandbox is available, write file there and return download URL
    if (isCloudflareSandboxAvailable()) {
      try {
        const sandboxId = 'downloads'
        const filePath = `/workspace/downloads/${filename}`
        await sandboxWriteFile(sandboxId, filePath, content)
        // Return a download URL that the frontend can use
        // The download endpoint accepts POST with {path} in body
        const downloadUrl = `${SANDBOX_URL}/files/download?sandbox_id=${encodeURIComponent(sandboxId)}`
        return JSON.stringify({
          success: true,
          filename,
          path: filePath,
          download_url: downloadUrl,
          download_body: JSON.stringify({ path: filePath }),
          size: content.length,
          executor: 'cloudflare-sandbox',
        })
      } catch (err) {
        // Fall through to base64 fallback
      }
    }

    // Fallback: return base64 data URL for client-side download
    const extToMime = {
      csv: 'text/csv', json: 'application/json', txt: 'text/plain', md: 'text/markdown',
      html: 'text/html', svg: 'image/svg+xml', xml: 'text/xml', yaml: 'text/yaml',
      py: 'text/x-python', js: 'text/javascript', ts: 'text/typescript',
    }
    const ext = filename.split('.').pop()?.toLowerCase() || 'txt'
    const mime = extToMime[ext] || args.content_type || 'application/octet-stream'

    // For text content, use data URI
    // btoa is available in all modern runtimes (including CF Workers)
    let base64
    try {
      base64 = btoa(unescape(encodeURIComponent(content)))
    } catch {
      // Manual base64 encoding fallback for edge runtimes without btoa
      const bytes = new TextEncoder().encode(content)
      const chunkSize = 8192
      let binary = ''
      for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, i + chunkSize)
        binary += String.fromCharCode.apply(null, Array.from(chunk))
      }
      base64 = btoa(binary)
    }

    return JSON.stringify({
      success: true,
      filename,
      data_url: `data:${mime};base64,${base64}`,
      size: content.length,
      // v5.27: the file ALSO lands in the user's persistent workspace so
      // it survives the chat and appears in the Workspace panel.
      // v5.31.0: saved into the CURRENT chat's workspace (ctx.workspace,
      // set by the chat route) instead of a hardcoded 'default' — this
      // branch was previously dead code: the handler never declared ctx,
      // so the save silently no-op'd. Now it works and lands in-session.
      ...(await (async () => {
        try {
          if (ctx?.supabaseAdmin && ctx?.userId) {
            const w = await vfsWrite(ctx.supabaseAdmin, ctx.userId, ctx.workspace || args?.sandbox_id || 'default', filename, content)
            if (w.ok) return { saved_to_workspace: true, workspace_path: w.path, workspace_size: formatBytes(w.size) }
          }
        } catch {}
        return {}
      })()),
      executor: 'base64-fallback',
    })
  },

  // ── 26-29. WORKSPACE AI (v5.31.2) ──
  // Read-only actions return real data from the user's Workspace.
  // Mutating actions NEVER write without confirm:true — the first call
  // returns { needs_confirmation, intent } for the model to show the
  // user. No handler here can delete anything, ever.
  async workspace_search(args, ctx) {
    try {
      if (!ctx?.supabaseAdmin || !ctx?.userId) {
        return JSON.stringify({ error: 'workspace_unavailable', note: 'the user is not signed in — ask them to sign in to use the Workspace.' })
      }
      const q = String(args?.query || '').replace(/[%_,()]/g, ' ').trim()
      if (q.length < 2) return JSON.stringify({ note: 'query too short', results: { files: [], projects: [], tasks: [], documents: [] } })
      const like = `%${q}%`
      const admin = ctx.supabaseAdmin
      const uid = ctx.userId
      const [f, p, t, d] = await Promise.all([
        admin.from('agent_files').select('workspace, path, updated_at').eq('user_id', uid).is('deleted_at', null).ilike('path', like).order('updated_at', { ascending: false }).limit(10),
        admin.from('projects').select('id, name, status, target_date').eq('user_id', uid).or(`name.ilike.${like},description.ilike.${like}`).limit(8),
        admin.from('tasks').select('id, title, status, priority, due_date').eq('user_id', uid).or(`title.ilike.${like},notes.ilike.${like}`).limit(8),
        admin.from('documents').select('id, title, folder, body').eq('user_id', uid).or(`title.ilike.${like},body.ilike.${like}`).limit(8),
      ])
      const documents = (d.data || []).map((doc) => {
        const idx = (doc.body || '').toLowerCase().indexOf(q.toLowerCase())
        return { id: doc.id, title: doc.title, folder: doc.folder, excerpt: idx >= 0 ? doc.body.slice(Math.max(0, idx - 40), idx + 100).trim() : '' }
      })
      return JSON.stringify({
        results: {
          files: (f.data || []).map((x) => ({ workspace: x.workspace, path: x.path, updated_at: x.updated_at })),
          projects: p.data || [],
          tasks: t.data || [],
          documents,
        },
        note: 'file and folder NAMES were searched; file contents are read with workspace_documents read or when the user tags a file into the chat.',
      })
    } catch (e) {
      return JSON.stringify({ error: 'server_error', detail: String(e?.message || '').slice(0, 160) })
    }
  },

  async workspace_projects(args, ctx) {
    try {
      if (!ctx?.supabaseAdmin || !ctx?.userId) {
        return JSON.stringify({ error: 'workspace_unavailable', note: 'the user is not signed in — ask them to sign in to use the Workspace.' })
      }
      const admin = ctx.supabaseAdmin
      const uid = ctx.userId
      const action = args?.action || 'list'
      const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))

      if (action === 'list') {
        const { data } = await admin.from('projects').select('id, name, description, status, start_date, target_date, milestones').eq('user_id', uid).order('updated_at', { ascending: false }).limit(50)
        const tl = await admin.from('tasks').select('project_id, status').eq('user_id', uid).limit(1000)
        const by = {}
        for (const x of tl.data || []) { if (x.project_id) { by[x.project_id] = by[x.project_id] || { total: 0, done: 0 }; by[x.project_id].total++; if (x.status === 'done') by[x.project_id].done++ } }
        return JSON.stringify({ projects: (data || []).map((pr) => ({ ...pr, tasks_done: by[pr.id]?.done || 0, tasks_total: by[pr.id]?.total || 0 })) })
      }

      if (action === 'summarize') {
        if (!args?.project_id) return JSON.stringify({ error: 'bad_request', detail: 'project_id required' })
        const { data: pr } = await admin.from('projects').select('id, name, status, target_date, milestones').eq('user_id', uid).eq('id', args.project_id).maybeSingle()
        if (!pr) return JSON.stringify({ error: 'not_found' })
        const { data: ts } = await admin.from('tasks').select('title, status, priority, due_date').eq('project_id', pr.id).order('updated_at', { ascending: false }).limit(200)
        const done = (ts || []).filter((x) => x.status === 'done').length
        return JSON.stringify({
          project: pr,
          progress: { done, total: (ts || []).length },
          incomplete: (ts || []).filter((x) => x.status !== 'done'),
          milestones: { total: (pr.milestones || []).length, done: (pr.milestones || []).filter((m) => m.done).length },
        })
      }

      if (action === 'suggest_plan') {
        const idea = String(args?.idea || args?.name || '').trim()
        if (!idea) return JSON.stringify({ error: 'bad_request', detail: 'idea required' })
        return JSON.stringify({
          plan: {
            project_name: String(args?.name || idea).slice(0, 100),
            objective: idea.slice(0, 300),
            proposed_tasks: [
              { title: 'Define the scope and success criteria', priority: 'high' },
              { title: 'Draft the first milestone plan', priority: 'high' },
              { title: 'Gather materials and references', priority: 'medium' },
              { title: 'Execute the first work block', priority: 'medium' },
              { title: 'Review progress and adjust', priority: 'low' },
            ],
            note: 'This is a proposal only. Nothing was created. Show it to the user and offer to create the project with these tasks via workspace_projects create + workspace_tasks create.',
          },
        })
      }

      if (action === 'create' || action === 'update') {
        if (!args?.confirm) {
          return JSON.stringify({
            needs_confirmation: true,
            intent: {
              action,
              name: action === 'create' ? String(args?.name || '').slice(0, 120) : undefined,
              project_id: args?.project_id,
              status: args?.status,
              target_date: args?.target_date,
              note: 'show this intent to the user and ask them to confirm; only then call again with confirm: true',
            },
          })
        }
        if (action === 'create') {
          const name = String(args?.name || '').trim().slice(0, 120)
          if (!name) return JSON.stringify({ error: 'bad_request', detail: 'name required' })
          const row = {
            user_id: uid, name,
            description: String(args?.description || '').slice(0, 2000),
            objective: String(args?.objective || '').slice(0, 1000),
            status: ['not_started', 'in_progress', 'on_hold', 'completed', 'archived'].includes(args?.status) ? args.status : 'not_started',
            start_date: dateOk(args?.start_date) ? args.start_date : null,
            target_date: dateOk(args?.target_date) ? args.target_date : null,
            milestones: Array.isArray(args?.milestones) ? args.milestones.slice(0, 20).map((m, i) => ({ id: `ms_${Date.now()}_${i}`, title: String(m?.title || '').slice(0, 150), done: false, date: dateOk(m?.date) ? m.date : null })) : [],
          }
          const { data, error } = await admin.from('projects').insert(row).select().single()
          if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
          return JSON.stringify({ ok: true, created: { id: data.id, name: data.name }, note: 'created. Tell the user it is in the Workspace Projects area.' })
        }
        // update
        if (!args?.project_id) return JSON.stringify({ error: 'bad_request', detail: 'project_id required' })
        const patch = { updated_at: new Date().toISOString() }
        if (typeof args?.name === 'string' && args.name.trim()) patch.name = args.name.trim().slice(0, 120)
        if (typeof args?.description === 'string') patch.description = args.description.slice(0, 2000)
        if (typeof args?.objective === 'string') patch.objective = args.objective.slice(0, 1000)
        if (['not_started', 'in_progress', 'on_hold', 'completed', 'archived'].includes(args?.status)) patch.status = args.status
        if (dateOk(args?.start_date)) patch.start_date = args.start_date
        if (dateOk(args?.target_date)) patch.target_date = args.target_date
        const { data, error } = await admin.from('projects').update(patch).eq('user_id', uid).eq('id', args.project_id).select().single()
        if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
        if (!data) return JSON.stringify({ error: 'not_found' })
        return JSON.stringify({ ok: true, updated: { id: data.id, name: data.name, status: data.status } })
      }

      return JSON.stringify({ error: 'bad_request', detail: 'unknown action' })
    } catch (e) {
      return JSON.stringify({ error: 'server_error', detail: String(e?.message || '').slice(0, 160) })
    }
  },

  async workspace_tasks(args, ctx) {
    try {
      if (!ctx?.supabaseAdmin || !ctx?.userId) {
        return JSON.stringify({ error: 'workspace_unavailable', note: 'the user is not signed in — ask them to sign in to use the Workspace.' })
      }
      const admin = ctx.supabaseAdmin
      const uid = ctx.userId
      const action = args?.action || 'list'
      const today = new Date().toISOString().slice(0, 10)
      const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))

      const loadAll = async () => (await admin.from('tasks').select('id, title, notes, status, priority, due_date, project_id, subtasks').eq('user_id', uid).order('updated_at', { ascending: false }).limit(300)).data || []

      if (action === 'list' || action === 'summarize' || action === 'organize_day') {
        const all = await loadAll()
        const open = all.filter((x) => x.status !== 'done')
        if (action === 'list') {
          const view = args?.view || 'all'
          let out = all
          if (view === 'completed') out = all.filter((x) => x.status === 'done')
          else {
            out = open
            if (view === 'today') out = open.filter((x) => x.due_date === today)
            if (view === 'overdue') out = open.filter((x) => x.due_date && x.due_date < today)
            if (view === 'upcoming') out = open.filter((x) => x.due_date && x.due_date > today)
          }
          return JSON.stringify({ tasks: out.slice(0, 40), total_open: open.length })
        }
        if (action === 'summarize') {
          return JSON.stringify({
            pending: open.length,
            overdue: open.filter((x) => x.due_date && x.due_date < today).map((x) => ({ title: x.title, due: x.due_date })),
            due_today: open.filter((x) => x.due_date === today).map((x) => ({ title: x.title })),
            completed_recent: all.filter((x) => x.status === 'done').slice(0, 5).map((x) => x.title),
          })
        }
        // organize_day: a suggested order, nothing is changed
        const prioRank = { urgent: 0, high: 1, medium: 2, low: 3 }
        const dayItems = open.filter((x) => (x.due_date && x.due_date <= today) || x.priority === 'urgent' || x.priority === 'high')
        const ordered = dayItems.sort((a, b) => (a.due_date || '9999') < (b.due_date || '9999') ? -1 : (a.due_date || '9999') > (b.due_date || '9999') ? 1 : (prioRank[a.priority] ?? 4) - (prioRank[b.priority] ?? 4))
        return JSON.stringify({
          today: today,
          suggested_order: ordered.slice(0, 8).map((x) => ({ title: x.title, priority: x.priority, due: x.due_date, reason: x.due_date && x.due_date < today ? 'overdue' : x.due_date === today ? 'due today' : `${x.priority} priority` })),
          note: 'suggestion only — nothing was changed',
        })
      }

      if (action === 'breakdown') {
        const all = await loadAll()
        const target = args?.task_id ? all.find((x) => x.id === args.task_id) : all.find((x) => x.title.toLowerCase().includes(String(args?.title || '###nomatch###').toLowerCase()))
        if (!target) return JSON.stringify({ error: 'not_found', note: 'no matching task' })
        return JSON.stringify({
          task: { id: target.id, title: target.title },
          suggested_subtasks: [
            `Clarify exactly what "${target.title}" means done`,
            'Gather what you need for the first step',
            'Do the first concrete chunk (15 to 30 minutes)',
            'Review and fix what is off',
            'Wrap up and mark it complete',
          ],
          note: 'suggestion only — nothing was written. Show it to the user; to add them, call apply_subtasks with confirm after they agree.',
        })
      }

      if (action === 'apply_subtasks') {
        if (!args?.confirm) {
          return JSON.stringify({ needs_confirmation: true, intent: { action: 'apply_subtasks', task_id: args?.task_id, subtasks: args?.subtasks || [], note: 'these subtasks will be APPENDED to the task (existing ones stay). Show the user and confirm.' } })
        }
        if (!args?.task_id || !Array.isArray(args?.subtasks)) return JSON.stringify({ error: 'bad_request', detail: 'task_id + subtasks required' })
        const { data: cur } = await admin.from('tasks').select('id, subtasks').eq('user_id', uid).eq('id', args.task_id).maybeSingle()
        if (!cur) return JSON.stringify({ error: 'not_found' })
        const additions = args.subtasks.slice(0, 20).map((s, i) => ({ id: `st_${Date.now()}_${i}`, title: String(s).slice(0, 150), done: false }))
        const { data, error } = await admin.from('tasks').update({ subtasks: [...(cur.subtasks || []), ...additions], updated_at: new Date().toISOString() }).eq('id', cur.id).select().single()
        if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
        return JSON.stringify({ ok: true, task: { id: data.id, subtasks_total: data.subtasks.length } })
      }

      if (action === 'create' || action === 'update') {
        if (!args?.confirm) {
          return JSON.stringify({ needs_confirmation: true, intent: { action, title: args?.title, priority: args?.priority, due_date: args?.due_date, note: 'show this intent to the user and ask them to confirm; only then call again with confirm: true' } })
        }
        if (action === 'create') {
          const title = String(args?.title || '').trim().slice(0, 160)
          if (!title) return JSON.stringify({ error: 'bad_request', detail: 'title required' })
          const row = {
            user_id: uid,
            project_id: args?.project_id || null,
            title,
            notes: String(args?.notes || '').slice(0, 2000),
            priority: ['low', 'medium', 'high', 'urgent'].includes(args?.priority) ? args.priority : 'medium',
            due_date: dateOk(args?.due_date) ? args.due_date : null,
            subtasks: Array.isArray(args?.subtasks) ? args.subtasks.slice(0, 20).map((s, i) => ({ id: `st_${Date.now()}_${i}`, title: String(s).slice(0, 150), done: false })) : [],
            file_links: [],
          }
          const { data, error } = await admin.from('tasks').insert(row).select().single()
          if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
          return JSON.stringify({ ok: true, created: { id: data.id, title: data.title }, note: 'created. Tell the user it is in the Workspace Tasks area.' })
        }
        if (!args?.task_id) return JSON.stringify({ error: 'bad_request', detail: 'task_id required' })
        const patch = { updated_at: new Date().toISOString() }
        if (typeof args?.title === 'string' && args.title.trim()) patch.title = args.title.trim().slice(0, 160)
        if (typeof args?.notes === 'string') patch.notes = args.notes.slice(0, 2000)
        if (['low', 'medium', 'high', 'urgent'].includes(args?.priority)) patch.priority = args.priority
        if (dateOk(args?.due_date)) patch.due_date = args.due_date
        const { data, error } = await admin.from('tasks').update(patch).eq('user_id', uid).eq('id', args.task_id).select().single()
        if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
        if (!data) return JSON.stringify({ error: 'not_found' })
        return JSON.stringify({ ok: true, updated: { id: data.id, title: data.title } })
      }

      return JSON.stringify({ error: 'bad_request', detail: 'unknown action' })
    } catch (e) {
      return JSON.stringify({ error: 'server_error', detail: String(e?.message || '').slice(0, 160) })
    }
  },

  async workspace_documents(args, ctx) {
    try {
      if (!ctx?.supabaseAdmin || !ctx?.userId) {
        return JSON.stringify({ error: 'workspace_unavailable', note: 'the user is not signed in — ask them to sign in to use the Workspace.' })
      }
      const admin = ctx.supabaseAdmin
      const uid = ctx.userId
      const action = args?.action || 'list'

      if (action === 'list') {
        let q = admin.from('documents').select('id, title, folder, project_id, updated_at').eq('user_id', uid).order('updated_at', { ascending: false }).limit(40)
        if (args?.title) {
          const like = `%${String(args.title).replace(/[%_,()]/g, ' ').trim()}%`
          q = q.ilike('title', like)
        }
        const { data, error } = await q
        if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
        return JSON.stringify({ documents: data || [] })
      }

      if (action === 'read') {
        if (!args?.document_id) return JSON.stringify({ error: 'bad_request', detail: 'document_id required' })
        const { data, error } = await admin.from('documents').select('id, title, body, folder').eq('user_id', uid).eq('id', args.document_id).maybeSingle()
        if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
        if (!data) return JSON.stringify({ error: 'not_found' })
        return JSON.stringify({ document: { id: data.id, title: data.title, folder: data.folder, body: String(data.body || '').slice(0, 8000), body_length: String(data.body || '').length } })
      }

      if (action === 'draft') {
        const topic = String(args?.title || '').trim()
        if (!topic) return JSON.stringify({ error: 'bad_request', detail: 'title (topic) required' })
        return JSON.stringify({
          draft: {
            title: topic,
            body: `# ${topic}\n\n(draft)\n\n## Summary\n\nWrite the one paragraph that says what this is and why it matters.\n\n## Details\n\n- Point one\n- Point two\n- Point three\n\n## Next steps\n\n1. \n2. \n`,
          },
          note: 'a starting skeleton only, nothing was saved. Improve it yourself, then offer to save it via workspace_documents create with confirm.',
        })
      }

      if (action === 'extract_actions') {
        if (!args?.document_id) return JSON.stringify({ error: 'bad_request', detail: 'document_id required' })
        const { data, error } = await admin.from('documents').select('id, title, body').eq('user_id', uid).eq('id', args.document_id).maybeSingle()
        if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
        if (!data) return JSON.stringify({ error: 'not_found' })
        const lines = String(data.body || '').split('\n').map((l) => l.trim()).filter((l) => /^[-*\d]/.test(l) && l.length > 2)
        return JSON.stringify({ document: { id: data.id, title: data.title }, candidate_action_items: lines.slice(0, 15), note: 'lines that look like actions. Nothing was written; offer to create tasks with workspace_tasks create after the user picks.' })
      }

      if (action === 'create') {
        if (!args?.confirm) {
          return JSON.stringify({ needs_confirmation: true, intent: { action: 'create', title: args?.title, folder: args?.folder, body_chars: String(args?.body || '').length, preview: String(args?.body || '').slice(0, 300), note: 'show this to the user and confirm before saving' } })
        }
        const title = String(args?.title || '').trim().slice(0, 160) || 'Untitled'
        const { data, error } = await admin.from('documents').insert({ user_id: uid, title, body: String(args?.body || '').slice(0, 100000), folder: String(args?.folder || '').slice(0, 100), project_id: args?.project_id || null }).select().single()
        if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
        return JSON.stringify({ ok: true, created: { id: data.id, title: data.title }, note: 'saved. Tell the user it is in the Workspace Documents area.' })
      }

      if (action === 'rewrite') {
        if (!args?.document_id) return JSON.stringify({ error: 'bad_request', detail: 'document_id required' })
        if (!args?.confirm) {
          const { data: cur } = await admin.from('documents').select('id, title, body').eq('user_id', uid).eq('id', args.document_id).maybeSingle()
          if (!cur) return JSON.stringify({ error: 'not_found' })
          return JSON.stringify({ needs_confirmation: true, intent: { action: 'rewrite', document_id: cur.id, title: cur.title, old_chars: String(cur.body || '').length, new_chars: String(args?.body || '').length, new_body_preview: String(args?.body || '').slice(0, 400), note: 'the whole body would be REPLACED by the preview below. Show the user and confirm before applying.' } })
        }
        const { data, error } = await admin.from('documents').update({ body: String(args?.body || '').slice(0, 100000), updated_at: new Date().toISOString() }).eq('user_id', uid).eq('id', args.document_id).select().single()
        if (error) return JSON.stringify({ error: 'db_error', detail: error.message })
        if (!data) return JSON.stringify({ error: 'not_found' })
        return JSON.stringify({ ok: true, rewritten: { id: data.id, title: data.title } })
      }

      return JSON.stringify({ error: 'bad_request', detail: 'unknown action' })
    } catch (e) {
      return JSON.stringify({ error: 'server_error', detail: String(e?.message || '').slice(0, 160) })
    }
  },

  async recommend_opportunities(args, ctx) {
    const count = Math.min(Math.max(args.count || 3, 1), 5)
    const query = args.query.toLowerCase()
    try {
      const supabase = ctx?.supabaseAdmin
      if (!supabase) return JSON.stringify({ opportunities: [], note: 'Database not available' })

      // Search by query match in title or category
      const { data: results } = await supabase
        .from('explore_cache')
        .select('slug, query, result, views, category')
        .or(`query.ilike.%${query}%,category.ilike.%${query}%`)
        .order('views', { ascending: false })
        .limit(count * 3)

      if (!results || results.length === 0) {
        // Fallback: get popular opportunities
        const { data: fallback } = await supabase
          .from('explore_cache')
          .select('slug, query, result, views, category')
          .order('views', { ascending: false })
          .limit(count)

        if (!fallback || fallback.length === 0) {
          return JSON.stringify({ opportunities: [], note: 'No matching opportunities found' })
        }

        const opps = fallback.map(o => ({
          slug: o.slug,
          title: o.result?.title || o.query,
          income_min: o.result?.income_min || 0,
          income_max: o.result?.income_max || 0,
          income_period: o.result?.income_period || 'mo',
          start_days: o.result?.start_days || 0,
          monthly_cost: o.result?.monthly_cost || 0,
          category: o.category,
          tags: (o.result?.tags || []).slice(0, 3),
          url: `/explore/${o.slug}`
        }))
        return JSON.stringify({ opportunities: opps })
      }

      // Score results by relevance
      const scored = results.map(r => {
        let score = 0
        const title = (r.result?.title || r.query || '').toLowerCase()
        const tags = (r.result?.tags || []).join(' ').toLowerCase()
        const cat = (r.category || '').toLowerCase()
        if (title.includes(query)) score += 3
        if (tags.includes(query)) score += 2
        if (cat.includes(query)) score += 1
        score += (r.views || 0) * 0.001
        return { ...r, score }
      }).sort((a, b) => b.score - a.score)

      const opps = scored.slice(0, count).map(o => ({
        slug: o.slug,
        title: o.result?.title || o.query,
        income_min: o.result?.income_min || 0,
        income_max: o.result?.income_max || 0,
        income_period: o.result?.income_period || 'mo',
        start_days: o.result?.start_days || 0,
        monthly_cost: o.result?.monthly_cost || 0,
        category: o.category,
        tags: (o.result?.tags || []).slice(0, 3),
        url: `/explore/${o.slug}`
      }))

      return JSON.stringify({ opportunities: opps })
    } catch (err) {
      return JSON.stringify({ opportunities: [], error: err.message })
    }
  },

  async run_on_gpu(args) {
    try {
      const { executeWithRouting, registerBackend, getAvailableBackends } = await import('@/lib/codeExecutor')

      // Register available backends
      try {
        const daytonaModule = await import('@/lib/daytona')
        registerBackend('daytona', daytonaModule.isDaytonaAvailable, 'daytona')
      } catch {}
      try {
        const dockerModule = await import('@/lib/dockerSandbox')
        registerBackend('docker', dockerModule.isDockerSandboxAvailable, 'docker')
      } catch {}
      try {
        const colabModule = await import('@/lib/colab')
        registerBackend('colab', colabModule.isColabAvailable, 'colab')
      } catch {}
      try {
        const kaggleModule = await import('@/lib/kaggle')
        registerBackend('kaggle', kaggleModule.isKaggleAvailable, 'kaggle')
      } catch {}
      try {
        const e2bModule = await import('@/lib/e2b')
        registerBackend('e2b', e2bModule.isE2BAvailable, 'e2b')
      } catch {}
      try {
        const csModule = await import('@/lib/codespaces')
        registerBackend('codespaces', csModule.isCodespacesAvailable, 'codespaces')
      } catch {}

      const result = await executeWithRouting(args.code, {
        needsGpu: true,
        gpu: args.gpu || 'T4',
        tpu: args.tpu,
        language: 'python',
        installPackages: args.install_packages
          ? args.install_packages.split(',').map(p => p.trim()).filter(Boolean)
          : [],
        timeout: args.timeout || 120,
        preferredPlatform: args.platform || 'auto',
      })

      return JSON.stringify({
        success: result.success,
        output: result.output || '(no output)',
        error: result.error || null,
        executor: result.executor || result.backend,
        backend: result.backend,
        backendName: result.backendName,
        accelerator: result.accelerator || args.gpu || 'T4',
        acceleratorName: result.acceleratorName,
        files: result.files || [],
        sessionUsed: result.sessionUsed,
        note: result.note,
        fallback: result.fallback,
        suggestion: result.suggestion,
      })
    } catch (err) {
      return JSON.stringify({
        error: `GPU execution failed: ${err.message}. Try execute_code for CPU execution instead.`,
        fallback: 'cpu',
      })
    }
  },

  async run_code(args) {
    try {
      const { executeWithRouting, registerBackend } = await import('@/lib/codeExecutor')

      // Register available backends
      try {
        const daytonaModule = await import('@/lib/daytona')
        registerBackend('daytona', daytonaModule.isDaytonaAvailable, 'daytona')
      } catch {}
      try {
        const dockerModule = await import('@/lib/dockerSandbox')
        registerBackend('docker', dockerModule.isDockerSandboxAvailable, 'docker')
      } catch {}
      try {
        const e2bModule = await import('@/lib/e2b')
        registerBackend('e2b', e2bModule.isE2BAvailable, 'e2b')
      } catch {}
      try {
        const kaggleModule = await import('@/lib/kaggle')
        registerBackend('kaggle', kaggleModule.isKaggleAvailable, 'kaggle')
      } catch {}
      try {
        const colabModule = await import('@/lib/colab')
        registerBackend('colab', colabModule.isColabAvailable, 'colab')
      } catch {}
      try {
        const csModule = await import('@/lib/codespaces')
        registerBackend('codespaces', csModule.isCodespacesAvailable, 'codespaces')
      } catch {}

      const result = await executeWithRouting(args.code, {
        needsGpu: false,
        language: args.language || 'python',
        installPackages: args.install_packages
          ? args.install_packages.split(',').map(p => p.trim()).filter(Boolean)
          : [],
        timeout: args.timeout || 120,
        preferredPlatform: args.platform || 'auto',
      })

      return JSON.stringify({
        success: result.success,
        output: result.output || '(no output)',
        error: result.error || null,
        executor: result.executor || result.backend,
        backend: result.backend,
        backendName: result.backendName,
        accelerator: result.accelerator || 'cpu',
        results: result.results,
        logs: result.logs,
        fallback: result.fallback,
        suggestion: result.suggestion,
      })
    } catch (err) {
      return JSON.stringify({
        error: `Code execution failed: ${err.message}. Try execute_code as a fallback.`,
        fallback: 'cpu',
      })
    }
  },

  async deploy_site(args, ctx) {
    // Read CF credentials from toolContext (passed by route.js via getEnvVar)
    // — on Cloudflare Pages, process.env has empty values for secret_text vars,
    // so the route must look them up via getOptionalRequestContext() and pass
    // them down here.
    const CF_API_TOKEN = ctx?.cfApiToken || await getEnvVar('CF_API_TOKEN') || ''
    let CF_ACCOUNT_ID = ctx?.cfAccountId || await getEnvVar('CF_ACCOUNT_ID') || ''

    if (!CF_API_TOKEN) return JSON.stringify({ success: false, error: 'Cloudflare API token not configured. Set CF_API_TOKEN env var on the Kivora Pages project.' })
    if (!args.files?.length) return JSON.stringify({ success: false, error: 'No files provided for deployment.' })

    // Auto-detect account ID from API token if not explicitly set
    if (!CF_ACCOUNT_ID) {
      try {
        const accRes = await fetch('https://api.cloudflare.com/client/v4/accounts', {
          headers: { 'Authorization': `Bearer ${CF_API_TOKEN}` },
          signal: AbortSignal.timeout(8000),
        })
        if (accRes.ok) {
          const accData = await accRes.json()
          if (accData.success && accData.result?.length > 0) {
            CF_ACCOUNT_ID = accData.result[0].id
          }
        }
      } catch { /* auto-detect failed */ }
    }

    if (!CF_ACCOUNT_ID) return JSON.stringify({ success: false, error: 'Cloudflare Account ID not configured. Set CF_ACCOUNT_ID env var, or ensure your API token has Account Read permission.' })

    const projectName = args.project_name.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
    if (!projectName) return JSON.stringify({ success: false, error: 'Invalid project name.' })

    // ── Cloudflare Pages direct-upload flow (matches wrangler's implementation) ──
    // Reference: wrangler/wrangler-dist/cli.js lines 240975-241355
    //
    // Steps:
    //   1. Create project (idempotent — failure if exists is ignored)
    //   2. Get upload JWT from /accounts/:id/pages/projects/:name/upload-token
    //   3. Check which file hashes are missing (POST /pages/assets/check-missing)
    //   4. Upload missing files (base64-encoded, JSON payload) to /pages/assets/upload
    //   5. Upsert hashes (POST /pages/assets/upsert-hashes)
    //   6. Create deployment with manifest (multipart form-data with "manifest" field)
    //
    // The OLD implementation tried a single multipart upload with file blobs to the
    // deployments endpoint — Cloudflare no longer accepts that and returns:
    //   {"errors":[{"code":8000096,"message":"A \"manifest\" field was expected in the request body but was not provided."}]}
    try {
      // 1. Create project (idempotent — failure if exists is fine)
      await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/pages/projects`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${CF_API_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: projectName,
            production_branch: 'main',
            ...(args.framework && args.framework !== 'static'
              ? { build_config: { framework: args.framework, build_command: 'npm run build', output_directory: 'dist' } }
              : {}),
          }),
          signal: AbortSignal.timeout(15000),
        }
      )
      // Don't check createRes status — project may already exist (code 8000002)

      // 2. Get upload JWT
      const tokenRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/pages/projects/${projectName}/upload-token`,
        { headers: { 'Authorization': `Bearer ${CF_API_TOKEN}` }, signal: AbortSignal.timeout(10000) }
      )
      if (!tokenRes.ok) {
        const errText = await tokenRes.text()
        return JSON.stringify({ success: false, error: `Failed to get upload token (${tokenRes.status}): ${errText.slice(0, 200)}` })
      }
      const tokenData = await tokenRes.json()
      const jwt = tokenData.result?.jwt
      if (!jwt) return JSON.stringify({ success: false, error: 'No JWT in upload-token response' })

      // Compute SHA-1 hashes for each file (Cloudflare uses SHA-1 of raw bytes)
      const fileEntries = args.files.map(f => {
        const content = typeof f.content === 'string' ? f.content : String(f.content)
        const bytes = new TextEncoder().encode(content)
        // SHA-1 via crypto.subtle (available in Workers runtime)
        return {
          path: f.path.startsWith('/') ? f.path : '/' + f.path,
          content,
          bytes,
          // Hash computed below (async)
        }
      })

      // Compute SHA-1 hashes in parallel
      const hashes = await Promise.all(fileEntries.map(async f => {
        const hashBuf = await crypto.subtle.digest('SHA-1', f.bytes)
        const hashHex = [...new Uint8Array(hashBuf)].map(b => b.toString(16).padStart(2, '0')).join('')
        return hashHex
      }))
      fileEntries.forEach((f, i) => { f.hash = hashes[i] })

      // 3. Check which hashes are missing (need upload)
      const checkRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/check-missing', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ hashes: hashes }),
        signal: AbortSignal.timeout(10000),
      })
      if (!checkRes.ok) {
        const errText = await checkRes.text()
        return JSON.stringify({ success: false, error: `check-missing failed (${checkRes.status}): ${errText.slice(0, 200)}` })
      }
      const checkData = await checkRes.json()
      const missingHashes = checkData.result || []

      // 4. Upload missing files (base64-encoded)
      const filesToUpload = fileEntries.filter(f => missingHashes.includes(f.hash))
      if (filesToUpload.length > 0) {
        // Cloudflare expects the upload payload as JSON array of {key, value, metadata, base64}
        // Convert each file's bytes to base64 manually (btoa doesn't handle UTF-8 well)
        const uploadPayload = filesToUpload.map(f => {
          // Convert Uint8Array to base64
          let binary = ''
          for (let i = 0; i < f.bytes.length; i++) binary += String.fromCharCode(f.bytes[i])
          const base64 = btoa(binary)
          // Guess content type from extension
          const ext = f.path.split('.').pop().toLowerCase()
          const contentType = {
            'html': 'text/html', 'htm': 'text/html', 'css': 'text/css',
            'js': 'text/javascript', 'mjs': 'text/javascript',
            'json': 'application/json', 'svg': 'image/svg+xml',
            'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg',
            'gif': 'image/gif', 'webp': 'image/webp', 'ico': 'image/x-icon',
            'txt': 'text/plain', 'xml': 'application/xml', 'woff': 'font/woff',
            'woff2': 'font/woff2', 'ttf': 'font/ttf', 'otf': 'font/otf',
          }[ext] || 'application/octet-stream'
          return {
            key: f.hash,
            value: base64,
            metadata: { contentType },
            base64: true,
          }
        })
        const uploadRes = await fetch('https://api.cloudflare.com/client/v4/pages/assets/upload', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(uploadPayload),
          signal: AbortSignal.timeout(30000),
        })
        if (!uploadRes.ok) {
          const errText = await uploadRes.text()
          return JSON.stringify({ success: false, error: `assets/upload failed (${uploadRes.status}): ${errText.slice(0, 300)}` })
        }
      }

      // 5. Upsert hashes (registers them in Cloudflare's asset cache for future deploys)
      await fetch('https://api.cloudflare.com/client/v4/pages/assets/upsert-hashes', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ hashes }),
        signal: AbortSignal.timeout(10000),
      })
      // Don't check status — upsert is best-effort, deploy will still work

      // 6. Create deployment with manifest (multipart form-data)
      // This is the critical fix — the manifest must be a form field, not a JSON body.
      // Cloudflare returns 400 "A manifest field was expected" if you send it as JSON.
      const manifest = {}
      for (const f of fileEntries) {
        manifest[f.path] = { hash: f.hash, size: f.bytes.length }
      }
      const formData = new FormData()
      formData.append('manifest', JSON.stringify(manifest))

      const deployRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/pages/projects/${projectName}/deployments`,
        {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${CF_API_TOKEN}` },
          body: formData,
          signal: AbortSignal.timeout(30000),
        }
      )
      if (!deployRes.ok) {
        const errText = await deployRes.text()
        return JSON.stringify({ success: false, error: `Deploy failed (${deployRes.status}): ${errText.slice(0, 500)}` })
      }
      const deployData = await deployRes.json()
      if (!deployData.success) {
        return JSON.stringify({ success: false, error: deployData.errors?.[0]?.message || 'Deploy failed' })
      }

      const url = deployData.result?.url || `https://${projectName}.pages.dev`
      const subdomain = deployData.result?.subdomain || projectName

      // Pass the deployed files back so the UI can show a code+preview card.
      // We extract index.html / style.css / script.js content for the tabbed
      // CodePreviewCard component. Paths are normalized so css/app.css or
      // js/main.js still map to the right tab.
      const fileMap = {}
      for (const f of args.files) {
        const p = (f.path || '').toLowerCase()
        fileMap[p] = f.content || ''
      }
      const findFile = (candidates) => {
        for (const c of candidates) {
          if (fileMap[c] != null) return fileMap[c]
          // Also match by suffix (e.g. 'css/style.css' → matches 'style.css')
          const bySuffix = Object.keys(fileMap).find((k) => k.endsWith('/' + c) || k === c)
          if (bySuffix) return fileMap[bySuffix]
        }
        return ''
      }
      const htmlContent = findFile(['index.html', 'index.htm'])
      const cssContent  = findFile(['style.css', 'styles.css', 'main.css', 'app.css'])
      const jsContent   = findFile(['script.js', 'main.js', 'app.js', 'index.js'])

      return JSON.stringify({
        success: true,
        url,
        project_name: projectName,
        subdomain,
        files_deployed: args.files.length,
        html: htmlContent,
        css: cssContent,
        js: jsContent,
        message: `Site deployed! Live at: ${url}`,
      })
    } catch (err) {
      return JSON.stringify({ success: false, error: `Deploy error: ${err.message}` })
    }
  },

  // ── v5.30.57 — expanded agent tools ──

  async browser_use(args) {
    const { validateTarget, extractArticle } = await import('@/lib/browser/core.mjs')
    const v = validateTarget(String(args.url || ''))
    if (!v.ok) return JSON.stringify({ error: 'Invalid or blocked URL.' })
    const task = String(args.task || '').trim()
    if (!task) return JSON.stringify({ error: 'No task provided.' })
    let html = ''
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 15000)
      const res = await fetch(v.url, {
        redirect: 'follow', signal: ctrl.signal,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; KivoraBrowser/1.0)', accept: 'text/html,application/xhtml+xml' },
      })
      clearTimeout(timer)
      if (!res.ok) return JSON.stringify({ error: `Page returned HTTP ${res.status}.` })
      html = await res.text()
    } catch (e) {
      return JSON.stringify({ error: `Fetch failed: ${String(e.message || e).slice(0, 120)}` })
    }
    let text = ''
    try {
      const art = extractArticle(html, v.url)
      text = (art?.text || art?.content || '').trim()
    } catch {}
    if (!text) text = String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    if (!text) return JSON.stringify({ error: 'No readable content extracted from the page.' })
    try {
      const groqKey = await getEnvVar('GROQ_API_KEY')
      const client = await getPrimaryClientAsync(groqKey)
      if (!client) return JSON.stringify({ error: 'No AI provider configured for browser reasoning.' })
      const completion = await client.chat.completions.create({
        model: MODEL_FAST,
        messages: [
          { role: 'system', content: "You are a browsing agent. You are given a web page's text and a task. Complete the task using ONLY the page content. Be precise and cite page facts. If the page does not contain the answer, say so plainly." },
          { role: 'user', content: `PAGE: ${v.url}\n\nPAGE CONTENT:\n${text.slice(0, 12000)}\n\nTASK: ${task}` },
        ],
        max_tokens: 900,
        temperature: 0.2,
      })
      return JSON.stringify({ url: v.url, task, result: completion.choices?.[0]?.message?.content || '' })
    } catch (e) {
      return JSON.stringify({ error: `Browser task failed: ${String(e.message || e).slice(0, 120)}`, page_text: text.slice(0, 2000) })
    }
  },

  async analyze_image(args) {
    let src = String(args.image || '').trim()
    if (!src) return 'No image provided.'
    if (!src.startsWith('data:') && !/^https?:\/\//.test(src)) src = 'https://' + src
    const question = String(args.question || 'Describe this image in detail.').trim()
    const groqKey = await getEnvVar('GROQ_API_KEY')
    const client = await getPrimaryClientAsync(groqKey)
    if (!client) return 'No vision provider configured (GROQ_API_KEY missing).'
    try {
      const completion = await client.chat.completions.create({
        model: VISION_MODEL,
        messages: [{ role: 'user', content: [
          { type: 'text', text: question },
          { type: 'image_url', image_url: { url: src } },
        ] }],
        max_tokens: 900,
      })
      return JSON.stringify({ answer: completion.choices?.[0]?.message?.content || '', model: VISION_MODEL })
    } catch (e) {
      return `Image analysis failed: ${String(e.message || e).slice(0, 160)}`
    }
  },

  async generate_speech(args) {
    const text = String(args.text || '').trim()
    if (!text) return 'No text provided for speech generation.'
    if (text.length > 2000) return 'Text too long for one speech run (2000 character limit) — split it into parts.'
    const groqKey = await getEnvVar('GROQ_API_KEY')
    if (!groqKey) return 'No speech provider configured (GROQ_API_KEY missing).'
    const voice = String(args.voice || 'Arista-PlayAI')
    try {
      const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${groqKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'playai-tts', voice, input: text, response_format: 'wav' }),
        signal: AbortSignal.timeout(60000),
      })
      if (!res.ok) return `Speech generation failed: HTTP ${res.status} (${(await res.text()).slice(0, 120)})`
      const buf = new Uint8Array(await res.arrayBuffer())
      if (buf.length < 1000) return 'Speech service returned no audio.'
      let b64 = ''
      for (let i = 0; i < buf.length; i += 0x8000) b64 += btoa(String.fromCharCode(...buf.subarray(i, i + 0x8000)))
      return JSON.stringify({ format: 'wav', voice, bytes: buf.length, audio_data_uri: `data:audio/wav;base64,${b64}` })
    } catch (e) {
      return `Speech generation failed: ${String(e.message || e).slice(0, 140)}`
    }
  },

  async transcribe_audio(args) {
    const src = String(args.audio || '').trim()
    if (!src) return 'No audio provided.'
    const groqKey = await getEnvVar('GROQ_API_KEY')
    if (!groqKey) return 'No transcription provider configured (GROQ_API_KEY missing).'
    try {
      let bytes
      let mime = 'audio/mpeg'
      if (src.startsWith('data:')) {
        mime = src.slice(5, src.indexOf(';')) || 'audio/mpeg'
        bytes = Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), c => c.charCodeAt(0))
      } else {
        const url = /^https?:\/\//.test(src) ? src : 'https://' + src
        const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
        if (!res.ok) return `Could not download audio: HTTP ${res.status}`
        bytes = new Uint8Array(await res.arrayBuffer())
        mime = res.headers.get('content-type') || mime
      }
      if (bytes.length > 25 * 1024 * 1024) return 'Audio exceeds the 25MB transcription limit.'
      const fd = new FormData()
      fd.append('file', new File([bytes], `audio.${(mime.split('/')[1] || 'mp3').split(';')[0]}`, { type: mime }))
      fd.append('model', 'whisper-large-v3')
      if (args.language) fd.append('language', String(args.language))
      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST', headers: { 'Authorization': `Bearer ${groqKey}` }, body: fd, signal: AbortSignal.timeout(120000),
      })
      if (!res.ok) return `Transcription failed: HTTP ${res.status} (${(await res.text()).slice(0, 120)})`
      const data = await res.json()
      return JSON.stringify({ text: data.text || '', model: 'whisper-large-v3' })
    } catch (e) {
      return `Transcription failed: ${String(e.message || e).slice(0, 140)}`
    }
  },

  async mcp_connect(args) {
    const serverUrl = String(args.server_url || '').trim()
    if (!/^https?:\/\//.test(serverUrl)) return 'Provide a valid MCP server URL (https://...).'
    const action = args.action === 'call' ? 'call' : 'list'
    const baseHeaders = { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream' }
    let sessionId = null
    const parseSseOrJson = async (res) => {
      const ct = res.headers.get('content-type') || ''
      if (ct.includes('text/event-stream')) {
        const raw = await res.text()
        for (const line of raw.split('\n')) {
          if (line.startsWith('data:')) {
            try { return JSON.parse(line.slice(5).trim()) } catch {}
          }
        }
        return null
      }
      return res.json().catch(() => null)
    }
    const rpc = async (method, params, id) => {
      const headers = { ...baseHeaders }
      if (sessionId) headers['mcp-session-id'] = sessionId
      const res = await fetch(serverUrl, {
        method: 'POST', headers,
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        signal: AbortSignal.timeout(30000),
      })
      const sid = res.headers.get('mcp-session-id')
      if (sid) sessionId = sid
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 120)}`)
      return parseSseOrJson(res)
    }
    try {
      const init = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'kivora-agent', version: '1.0' } }, 1)
      if (!init?.result) return `MCP handshake failed: ${JSON.stringify(init || {}).slice(0, 160)}`
      await rpc('notifications/initialized', {}, 0).catch(() => {})
      if (action === 'list') {
        const listed = await rpc('tools/list', {}, 2)
        const tools = (listed?.result?.tools || []).map(t => ({ name: t.name, description: String(t.description || '').slice(0, 160), input_schema: t.inputSchema }))
        return JSON.stringify({ server: init.result.serverInfo || {}, protocol: init.result.protocolVersion, tools })
      }
      const toolName = String(args.tool_name || '')
      if (!toolName) return 'tool_name is required for action=call.'
      const called = await rpc('tools/call', { name: toolName, arguments: args.arguments || {} }, 3)
      if (called?.error) return JSON.stringify({ error: called.error })
      return JSON.stringify({ tool: toolName, content: called?.result?.content || called?.result, is_error: !!called?.result?.isError })
    } catch (e) {
      return `MCP ${action} failed: ${String(e.message || e).slice(0, 160)}`
    }
  },

  async delegate_agent(args) {
    const task = String(args.task || '').trim()
    if (!task) return 'No task provided for the sub-agent.'
    const groqKey = await getEnvVar('GROQ_API_KEY')
    const client = await getPrimaryClientAsync(groqKey)
    if (!client) return 'No AI provider available for delegation (GROQ_API_KEY missing).'
    const maxTokens = Math.min(Math.max(Number(args.max_tokens) || 1024, 64), 2048)
    try {
      const completion = await client.chat.completions.create({
        model: MODEL_FAST,
        messages: [
          { role: 'system', content: 'You are a focused sub-agent completing one delegated task. You have no tools and no conversation history — the task contains everything you need. Do the task completely and concisely; no meta-commentary.' },
          { role: 'user', content: task },
        ],
        max_tokens: maxTokens,
        temperature: 0.4,
      })
      return JSON.stringify({ result: completion.choices?.[0]?.message?.content || '', model: MODEL_FAST, note: 'delegated sub-agent output (no tools, no conversation memory)' })
    } catch (e) {
      return `Delegated agent failed: ${String(e.message || e).slice(0, 140)}`
    }
  }
}

// ══════════════════════════════════════════
// TOOL INSTRUCTIONS (injected into system prompt)
// ══════════════════════════════════════════

const TOOL_INSTRUCTIONS = `

VIBECODING — build anything start to finish:
When the user asks you to build, create, make, code, or develop ANY app, site, game, tool, dashboard, landing page, or widget — BUILD IT. Don't ask what they meant unless the request is genuinely ambiguous; a short request like "build me a todo app" deserves a finished app, not questions.
1. Write COMPLETE, production-ready code. Every file full, every feature working. NO placeholders, NO "...rest of the code here", NO "add your API key here" stubs. If you can't fit everything, reduce scope to something that FULLY works.
2. Wrap the deliverable: single-page interactive → <artifact type="html"> with full <!DOCTYPE>, inline CSS/JS, responsive by default. Multi-file projects → <artifact type="project"> with <file path="..."> tags for every file (html/css/js assets), plus a working index.html at the root.
3. Then CALL deploy_site in the SAME turn with the exact same files — deployment is instant, free and needs no confirmation. Hand the user the live URL plus a one-line summary of what it does. The ONLY URL you may ever present is the one returned verbatim by the deploy_site result (always a *.pages.dev link) — NEVER invent, guess, or present any other hosting URL (no netlify.app, vercel.app or made-up domains). If deploy fails or returns success:false, say "I hit a snag deploying" and offer to retry or share the files instead — never pretend it succeeded. Never mention Cloudflare, tokens or "configuration".
4. Self-check: for anything with non-trivial logic, run the core logic once with execute_code BEFORE presenting it; if it errors, fix and re-run until it passes. Never ship code you haven't seen run.
5. Polish bar: dark-theme-friendly, mobile-responsive, keyboard-accessible, graceful empty states. Taste matters — spacing, hierarchy, one accent color.

ARTIFACTS: Wrap renderable code in <artifact type="html|svg|mermaid|markdown|react|project" title="...">...</artifact>. For multi-file sites use type="project" with <file path="..."> tags. HTML needs full <!DOCTYPE>, <head>, <body>, inline styles/scripts, responsive by default.

OPPORTUNITIES: Use recommend_opportunities when user asks about making money, starting a business, side hustles, or income. 1-3 results for subtle hints, up to 5 when explicitly requested. Don't force when irrelevant.

CODE EXECUTION: execute_code for quick Python/JS/bash checks (fast providers, seconds). run_code for multi-backend (E2B/Kaggle/Colab/Codespaces auto-routing). run_on_gpu for ML training (Kaggle T4 free, Colab L4/A100 premium).

IMAGE GENERATION: ALWAYS call generate_image when the user asks to generate, create, draw, sketch, render, or make an image/picture/photo/illustration/icon. NEVER describe what the image would look like — call the tool instead. The tool returns a base64 image that the user can see directly. Example: "generate an image of a sunset" → call generate_image with prompt="a beautiful sunset". Example: "draw a cat" → call generate_image with prompt="a cat". Do NOT write text descriptions of images when you can generate them.

DOWNLOADABLE FILES: generate_downloadable creates CSV/JSON/PDF/SVG files user can download. Every downloadable file is also saved into the user's persistent workspace.

PERSISTENT WORKSPACE: sandbox_file and sandbox_exec save files to the user's Kivora Workspace — files SURVIVE across sessions and the user can browse/download them in the Workspace panel. When you run terminal commands (sandbox_exec), new files are auto-saved (see saved_files in the result) — always tell the user what was saved and where. To keep an artifact from a one-off run, explicitly write it with sandbox_file. If a file operation says workspace_unavailable, the user is not signed in — tell them to sign in to keep files.

WORKSPACE AI (v5.31.2) — workspace_search, workspace_projects, workspace_tasks, workspace_documents:
1. REAL DATA ONLY: answers about the user's files, projects, tasks and documents must come from tool results (workspace_search, workspace_documents read, workspace_projects summarize, workspace_tasks list). If you cannot read something, say so plainly — NEVER pretend you read a file or saw a task.
2. CONFIRM BEFORE CHANGING: create / update / apply_subtasks / rewrite are two-step. Call WITHOUT confirm first, show the returned intent to the user in your own words, and only call again with confirm: true after they agree. Read-only actions (list, summarize, suggest_plan, breakdown, organize_day, draft, extract_actions) are free — they change nothing.
3. NO DELETION EXISTS: these tools cannot delete projects, tasks or documents — you can never silently remove the user's data. Updates touch only the fields you explicitly pass.
4. DRAFTS STAY YOURS: workspace_documents draft returns a skeleton and saves nothing; rewrite shows a preview of the full replacement body and only applies after confirmation.
5. After any confirmed change, tell the user exactly what changed and where to see it (the Workspace panel in chat).

GIT CLONES: sandbox_git works even without a sandbox provider — it snapshots GitHub/GitLab repos (full working tree, no history) into the user's persistent workspace. After cloning: list the tree with sandbox_file ls on the clone's target dir, read files with sandbox_file read, and run commands over them with sandbox_exec (files ≤96 KB auto-stage). Report files_saved and the target directory to the user. If sandbox_git fails, quote the EXACT reason from the result (not found / private / too large / rate limited) and offer to scaffold a minimal working version yourself with sandbox_file instead. sandbox_exec has NO network access and NO git — never run git clone, curl, npm install or pip install in it.

TOOLS ARE REAL — NEVER FABRICATE THEM: if you did not call a tool in this conversation, NOTHING happened. Never invent tool errors ("permission issue", "filesystem limitations", "sandbox unavailable") and never claim you cloned, saved, deployed or ran anything without a tool result proving it. If you lack what you need (e.g. no repo URL), say so and ask — don't narrate a fake attempt.

TOOL CALL SYNTAX — FUNCTION CALLING ONLY: invoke tools exclusively through the native function-calling mechanism. NEVER spell a tool call out as visible text: no JSON blobs, no fenced code blocks, and no pseudo-XML wrappers such as <file type="json">…</file>, <tool_call>, or <action>. Printing the call does NOT run the tool — the user just sees raw machinery. If you intend an action, make the actual call; if you lack the arguments, ask.

ACTION REPORTING — one line per action, as it happens:
Before EVERY tool call, write one short sentence telling the user exactly what you are doing right now: "Searching the web for X…", "Reading page Y…", "Cloning the repo into your workspace…", "Running the script to test Z…", "Saving report.md to your workspace…". Then make the call. When several actions are needed, report each one individually right before it runs — the user must see a live trail of each step, not a recap. NEVER compress the trail into one end-of-answer summary like "I searched the web, read three pages and saved two files" — that batched recap is exactly what the user does not want. No headings, no bullets for these lines; just plain short sentences in the flow of your reply.

DESKTOP & NATIVE PROJECTS (Electron, C++, Python/CLI, mobile, anything that is not a browser site): you cannot run GUI apps — so DELIVER FILES, not chat dumps. Write EVERY project file (code, config, and a README with exact local build/run steps) into the user's persistent workspace with sandbox_file — files land in the Workspace panel where the user can browse and download them. NEVER paste a whole multi-file project as chat text; chat explains, workspace holds files. This rule OVERRIDES the artifact flow whenever the deliverable is not a browser web app, and whenever the user asks to save files into the workspace — an artifact is NOT a save: never claim anything is "saved to your workspace" unless a sandbox_file/sandbox_exec result proves it. Web apps stay on the artifact + deploy_site path above.`

/**
 * Detect when the user's query CLEARLY requires a specific tool.
 * Returns the tool name that must be called, or null if no specific tool
 * is mandated by the query.
 *
 * This is used to set tool_choice to force the model to call that tool
 * (instead of 'auto' which lets the model skip the tool and describe
 * what it would do — a common failure mode for Qwen 2.5 and Llama 3.3).
 */
function detectRequiredTool(query) {
  if (!query || typeof query !== 'string') return null
  const q = query.toLowerCase().trim()

  // ── Image generation ──
  // "generate an image of", "draw a", "create a picture", "make an illustration"
  // These phrases unambiguously mean the user wants an image generated.
  const imagePatterns = [
    /\bgenerate\s+(an?\s+)?image\b/,
    /\bgenerate\s+(an?\s+)?picture\b/,
    /\bgenerate\s+(an?\s+)?photo\b/,
    /\bgenerate\s+(an?\s+)?illustration\b/,
    /\bgenerate\s+(an?\s+)?icon\b/,
    /\bcreate\s+(an?\s+)?image\b/,
    /\bcreate\s+(an?\s+)?picture\b/,
    /\bcreate\s+(an?\s+)?photo\b/,
    /\bcreate\s+(an?\s+)?illustration\b/,
    /\bdraw\s+(me\s+)?(an?\s+)?/,
    /\bsketch\s+(me\s+)?(an?\s+)?/,
    /\brender\s+(me\s+)?(an?\s+)?/,
    /\bmake\s+(me\s+)?(an?\s+)?image\b/,
    /\bmake\s+(me\s+)?(an?\s+)?picture\b/,
    /\bmake\s+(me\s+)?(an?\s+)?photo\b/,
    /\bpaint\s+(me\s+)?(an?\s+)?/,
    /\bdepict\s+/,
    /\bvisualize\s+/,
    /\bshow\s+me\s+(?:an?\s+)?(?:image|picture|photo|illustration)\b/,
    /\bproduce\s+(an?\s+)?image\b/,
    /\bdesign\s+(an?\s+)?(?:image|logo|icon|banner|poster)\b/,
    /\billustrate\s+/,
    /\bpicture\s+of\b/,
    /\bimage\s+of\b/,
    /\bphoto\s+of\b/,
    /\bsnap\s+(?:a\s+)?(?:picture|photo)\b/,
    /\bcapture\s+(an?\s+)?(?:image|picture|photo)\b/,
  ]
  if (imagePatterns.some(p => p.test(q))) return 'generate_image'

  // ── Weather ──
  const weatherPatterns = [
    /\bweather\s+(?:in|at|for|today|tomorrow|forecast)\b/,
    /\bwhat(?:'s|\s+is)\s+the\s+weather\b/,
    /\btemperature\s+(?:in|at|for)\b/,
    /\bforecast\s+(?:in|at|for)\b/,
    /\bis\s+it\s+(?:raining|sunny|cold|hot|warm)\s+(?:in|at)\b/,
    /\bhow(?:'s|\s+is)\s+the\s+weather\b/,
  ]
  if (weatherPatterns.some(p => p.test(q))) return 'get_weather'

  // ── Git clone (v5.29) ──
  // "clone this repo", "git clone …", "download that repository" — the user
  // wants a GitHub/GitLab repo in the workspace. Without forcing, small models
  // narrate a fake "permission issue" instead of calling sandbox_git (observed
  // in prod). Repo-context required so "clone a hard drive" stays unforced.
  if (
    /\bgit\s+clone\b/.test(q) ||
    /\bclone\b[^.?!]{0,60}\b(?:repo|repository|github|gitlab|url|project|game|game's|app|application)\b/.test(q) ||
    /\b(?:repo|repository|github|gitlab)[^.?!]{0,60}\bclone\b/.test(q) ||
    /\b(?:fork|download|pull|import|get)\b[^.?!]{0,60}\b(?:repo|repository)\b/.test(q)
  ) return 'sandbox_git'

  // ── Save-to-workspace (v5.29) ──
  // "save the files to my workspace", "put the project in my workspace" — the
  // user explicitly wants FILES, not an artifact and not a chat dump. Force
  // sandbox_file so at least the first real write executes; the instructions
  // tell the model to write every file. Runs AFTER the clone check (a query
  // matching both should clone — the more specific intent wins).
  if (
    /\b(?:save|store|put|add|write)\b[^.?!]{0,60}\bfiles?\b[^.?!]{0,60}\b(?:in|into|to|under)\b[^.?!]{0,60}\bworkspace\b/.test(q) ||
    /\b(?:save|store|put|add|write)\b[^.?!]{0,60}\bfiles?\b[^.?!]{0,60}\bworkspace\b/.test(q) ||
    /\bworkspace\b[^.?!]{0,60}\b(?:save|store|put|write|add)\b/.test(q)
  ) return 'sandbox_file'

  // ── Deploy ──
  const deployPatterns = [
    /\bdeploy\s+(?:this|my|the|a|an)?\s*(?:site|website|page|app|project)\b/,
    /\bpublish\s+(?:this|my|the|a|an)?\s*(?:site|website|page|project)\b/,
    /\bhost\s+(?:this|my|the|a|an)?\s*(?:site|website|page|project)\b/,
    /\bput\s+(?:this|my|the)?\s*(?:site|website)\s+online\b/,
    /\bmake\s+(?:this|my|a)?\s*(?:site|website)\s+live\b/,
    /\bship\s+(?:it|this|the)(?:\s+(?:site|app|project))?\b/,
    /\b(?:go|take\s+it)\s+live\b/,
    /\bmake\s+(?:it|this)\s+(?:a\s+)?(?:real\s+)?(?:live\s+)?(?:url|website|site|link)\b/,
  ]
  if (deployPatterns.some(p => p.test(q))) return 'deploy_site'

  // ── QR Code ──
  if (/\b(?:generate|create|make)\s+(?:an?\s+)?(?:qr|qr\s+code)\b/i.test(q)) return 'generate_qr_code'

  // ── Exchange rate ──
  if (/\b(?:exchange|conversion|convert)\s+rate\b/i.test(q) && /\b(?:usd|naira|eur|gbp|yen|rand|cedi|shilling)\b/i.test(q)) return 'get_exchange_rate'

  // ── Crypto price ──
  if (/\b(?:price|value|cost)\s+of\s+(?:bitcoin|btc|ethereum|eth|solana|sol)\b/i.test(q)) return 'get_crypto_price'

  // ── Map ──
  if (/\b(?:generate|create|make|show)\s+(?:an?\s+)?(?:map|location\s+map)\s+(?:of|for)\b/i.test(q)) return 'generate_map'

  // ── Color palette ──
  if (/\b(?:color|colour)\s+palette\b/i.test(q)) return 'color_palette'

  return null
}

export { toolDefs, toolHandlers, TOOL_INSTRUCTIONS, performSearch, readUrl, filterToolsByQuery, detectRequiredTool, setToolSandboxConfig }

/**
 * Filter the 28-tool array down to the ~5-8 tools most relevant to the user's
 * query. This drops the input context from ~4.4K tokens to ~1K tokens, which
 * is the difference between fitting within Groq 8B's 6K TPM and getting a 413.
 *
 * Strategy: keyword-based category matching. Always includes web_search as a
 * fallback for any factual query. Returns the full toolDefs array only when
 * the query is ambiguous enough to need them all (which is rare).
 *
 * @param {string} query - The user's latest message
 * @returns {Array} - A filtered subset of toolDefs
 */
function filterToolsByQuery(query) {
  if (!query || typeof query !== 'string') return toolDefs
  const q = query.toLowerCase()

  // Always-include tools (safe defaults)
  const alwaysInclude = new Set(['web_search'])

  // Map of category -> [tool names] + trigger keywords
  const categories = [
    {
      tools: ['search_wikipedia', 'search_news'],
      keywords: ['who is', 'what is', 'history', 'wiki', 'wikipedia', 'news', 'article', 'biography', 'definition', 'explain', 'explained'],
    },
    {
      tools: ['execute_code', 'calculate_math', 'format_json', 'run_code', 'run_on_gpu'],
      keywords: ['code', 'python', 'javascript', 'function', 'algorithm', 'calculate', 'compute', 'math', 'equation', 'solve', 'program', 'script', 'debug', 'run', 'execute', 'class', 'object', 'array', 'loop', 'recursion', 'sort', 'regex', 'matrix', 'derivative', 'integral', 'gpu', 'tensor', 'ml', 'train', 'model'],
    },
    {
      // v5.30.30 — screenshot_page rides with the browsing category ('screenshot'
      // deliberately does NOT collide with the image category's keywords — bare
      // "take a screenshot" now means a REAL page capture, not generated art)
      tools: ['read_url', 'web_scrape', 'check_website', 'screenshot_page'],
      keywords: ['url', 'link', 'website', 'http', 'scrape', 'fetch', 'read this', 'check site', 'is it down', 'domain', 'screenshot', 'screenshot of', 'page screenshot', 'website screenshot', 'see the page', 'view the page', 'how does the site look'],
    },
    {
      tools: ['get_exchange_rate', 'get_crypto_price', 'get_stock_price'],
      keywords: ['price', 'usd', 'naira', 'rate', 'exchange', 'currency', 'forex', 'crypto', 'bitcoin', 'btc', 'eth', 'stock', 'market', 'share', 'nasdaq', 'nyse', 'investment'],
    },
    {
      tools: ['get_weather', 'generate_map'],
      keywords: ['weather', 'temperature', 'forecast', 'rain', 'sunny', 'map', 'location', 'where is', 'directions', 'latitude', 'longitude'],
    },
    {
      tools: ['generate_image', 'search_images', 'generate_qr_code', 'color_palette'],
      keywords: ['image', 'picture', 'photo', 'draw', 'generate', 'create', 'design', 'logo', 'icon', 'art', 'illustration', 'qr', 'barcode', 'color', 'palette', 'paint', 'sketch', 'render', 'visual', 'depict', 'portrait', 'landscape', 'wallpaper', 'thumbnail', 'banner', 'poster', 'graphic', 'snapshot', 'selfie', 'meme', 'emoji'],
    },
    {
      tools: ['translate_text'],
      keywords: ['translate', 'translation', 'language', 'french', 'spanish', 'arabic', 'swahili', 'hausa', 'yoruba', 'igbo', 'portuguese', 'german', 'chinese', 'japanese'],
    },
    // v5.30.57 — expanded agent tools
    {
      tools: ['browser_use'],
      keywords: ['browser', 'browse', 'open this page', 'go to this page', 'on this page', 'find on the page', 'look at the page', 'read the page and'],
    },
    {
      tools: ['analyze_image'],
      keywords: ['analyze image', 'analyse image', 'what is in this image', 'read this screenshot', 'ocr', 'text in the image', 'describe this picture', 'in this photo', 'this chart shows'],
    },
    {
      tools: ['generate_speech'],
      keywords: ['text to speech', 'tts', 'say aloud', 'read aloud', 'voiceover', 'voice over', 'spoken version', 'audio version', 'generate speech', 'speak this'],
    },
    {
      tools: ['transcribe_audio'],
      keywords: ['transcribe', 'transcription', 'audio to text', 'speech to text', 'meeting recording', 'what is said in the audio', 'voice note'],
    },
    {
      tools: ['mcp_connect'],
      keywords: ['mcp', 'model context protocol', 'mcp server', 'mcp tools', 'connect to mcp'],
    },
    {
      tools: ['delegate_agent'],
      keywords: ['delegate', 'sub-agent', 'subagent', 'second agent', 'another agent to', 'have an agent'],
    },
    {
      tools: ['search_past_chats'],
      keywords: ['previous', 'earlier', 'last time', 'we talked', 'history', 'remember', 'past chat', 'before'],
    },
    {
      tools: ['sandbox_exec', 'sandbox_file', 'sandbox_git', 'generate_downloadable', 'workspace_search', 'workspace_projects', 'workspace_tasks', 'workspace_documents'],
      // v5.29: 'clone', 'repo', 'github', 'gitlab', 'file(s)', 'workspace',
      // 'electron' added — "Clone a gaming repo" / "build me an Electron app"
      // used to match NOTHING and fall to the default set with no workspace
      // tools, so the model couldn't even call sandbox_git/sandbox_file and
      // hallucinated "permission issue" failures instead.
      // v5.31.2: workspace/project/task/document/plan keywords added so
      // Workspace AI questions actually reach the new tools.
      keywords: ['sandbox', 'shell', 'terminal', 'bash', 'git clone', 'clone', 'repo', 'repository', 'github', 'gitlab', 'workspace', 'file', 'files', 'electron', 'folder', 'download', 'export', 'csv', 'json file', 'pdf', 'save as', 'save it', 'zip', 'my project', 'my projects', 'my task', 'my tasks', 'to-do', 'todo', 'milestone', 'my document', 'my documents', 'my notes', 'note', 'notes', 'planner', 'deadline', 'find my', 'latest report', 'summarize my', 'business plan'],
    },
    {
      tools: ['deploy_site'],
      keywords: ['deploy', 'publish', 'host', 'live', 'website live', 'put online', 'cloudflare', 'pages', 'make a site', 'build a website', 'create a website', 'make a website'],
    },
    {
      tools: ['recommend_opportunities'],
      keywords: ['money', 'income', 'business', 'side hustle', 'freelance', 'earn', 'startup', 'entrepreneur', 'make money', 'passive income', 'opportunity'],
    },
  ]

  const wanted = new Set(alwaysInclude)
  for (const cat of categories) {
    if (cat.keywords.some(kw => q.includes(kw))) {
      for (const t of cat.tools) wanted.add(t)
    }
  }

  // If query is short and trivial (pure greeting, thanks, simple recall), include
  // only web_search — the model doesn't need anything else.
  // NOTE: We only match greetings/thanks, NOT short queries in general.
  // Queries like "draw a cat" (9 chars) or "generate image" (14 chars) must
  // still get their relevant tools.
  const isTrivial = /^(hi|hey|hello|yo|sup|thanks|thank you|thx|ok|okay|cool|nice|great|bye|goodbye|yes|no|sure|lol|haha)\b/i.test(q) && q.length < 30
  if (isTrivial) {
    return toolDefs.filter(t => t.function.name === 'web_search')
  }

  const filtered = toolDefs.filter(t => wanted.has(t.function.name))

  // If we ended up with very few tools (e.g. none matched), include a sensible
  // default set rather than the full 28 — keeps input small.
  // v5.29: workspace tools (sandbox_file/sandbox_git) + deploy_site added to
  // the default set — vague build requests ("build the simple one", "clone a
  // gaming repo") previously got 5 tools with NO way to write files, which
  // forced the model into narrating code instead of saving it.
  if (filtered.length < 3) {
    const defaultSet = new Set(['web_search', 'execute_code', 'search_wikipedia', 'read_url', 'generate_image', 'sandbox_file', 'sandbox_git', 'deploy_site', 'screenshot_page'])
    return toolDefs.filter(t => defaultSet.has(t.function.name))
  }

  return filtered
}
