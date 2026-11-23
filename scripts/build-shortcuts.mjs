#!/usr/bin/env node
// Builds and Apple-signs the bet365 Siri Shortcuts (.shortcut) packages for iOS / macOS 27.3.
// Produces readable `.spec.json` files (deterministic across OSes) and Apple-signed `.shortcut`
// binaries via `/usr/bin/shortcuts sign --mode anyone` on macOS.
//
// Usage:
//   node scripts/build-shortcuts.mjs                         # build & sign to platform-packages/siri-shortcuts/
//   node scripts/build-shortcuts.mjs --origin https://...    # override default Server URL
//   node scripts/build-shortcuts.mjs --check                 # verify specs & signed files exist and match
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT_DIR = path.join(ROOT, 'platform-packages', 'siri-shortcuts')
const DEFAULT_ORIGIN = 'https://bet365-mcp.vercel.app'
const APPLE_GREEN_RGBA = 431817727 // 0x19BD67FF — Apple Shortcuts emerald green

const args = process.argv.slice(2)
const checkOnly = args.includes('--check')
const originIdx = args.indexOf('--origin')
const ORIGIN = (originIdx >= 0 && args[originIdx + 1] ? args[originIdx + 1] : process.env.SHORTCUT_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '')

const OBJ = '\uFFFC' // Apple Shortcuts attachment placeholder

/** Builds a WFTextTokenString from literal strings and attachment descriptors. */
function tokenString(parts) {
  let str = ''
  const attachmentsByRange = {}
  for (const part of parts) {
    if (typeof part === 'string') {
      str += part
    } else {
      const pos = str.length
      str += OBJ
      attachmentsByRange[`{${pos}, 1}`] = part
    }
  }
  const value = Object.keys(attachmentsByRange).length ? { attachmentsByRange, string: str } : { string: str }
  return { Value: value, WFSerializationType: 'WFTextTokenString' }
}

/** Direct parameter attachment pointing to a prior action's output. */
function outputAttachment(uuid, outputName) {
  return {
    Value: { Type: 'ActionOutput', OutputUUID: uuid, OutputName: outputName },
    WFSerializationType: 'WFTextTokenAttachment',
  }
}

function outputRef(uuid, outputName) {
  return { Type: 'ActionOutput', OutputUUID: uuid, OutputName: outputName }
}

function extensionInputRef() {
  return { Type: 'ExtensionInput' }
}

function jsonDictField(entries) {
  return {
    Value: {
      WFDictionaryFieldValueItems: entries.map(([key, parts]) => ({
        WFItemType: 0,
        WFKey: tokenString([key]),
        WFValue: tokenString(parts),
      })),
    },
    WFSerializationType: 'WFDictionaryFieldValue',
  }
}

function makeUuid(tag) {
  // Deterministic valid uppercase UUID v4-shaped identifier from a fixed short tag.
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b1
  let h3 = 0x85ebca77
  let h4 = 0xc2b2ae3d
  for (let i = 0; i < tag.length; i++) {
    const c = tag.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0
    h3 = Math.imul(h3 ^ (c * 31), 0xc2b2ae35) >>> 0
    h4 = Math.imul(h4 ^ (c * 17 + i), 0x27d4eb2f) >>> 0
  }
  const hex = [h1, h2, h3, h4].map((n) => n.toString(16).padStart(8, '0')).join('').toUpperCase()
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-A${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/** Common top-level config actions (indices 0 & 1) wired to WFWorkflowImportQuestions. */
function configPrefix(prefix) {
  const serverUuid = makeUuid(`${prefix}:server`)
  const formatUuid = makeUuid(`${prefix}:format`)
  const actions = [
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.gettext',
      WFWorkflowActionParameters: {
        UUID: serverUuid,
        CustomOutputName: 'Server URL',
        WFTextActionText: ORIGIN,
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.gettext',
      WFWorkflowActionParameters: {
        UUID: formatUuid,
        CustomOutputName: 'Odds Format',
        WFTextActionText: 'american',
      },
    },
  ]
  const importQuestions = [
    {
      ActionIndex: 0,
      Category: 'Parameter',
      DefaultValue: ORIGIN,
      ParameterKey: 'WFTextActionText',
      Text: 'bet365 Odds Server URL (keep default unless using a corporate dev host)',
    },
    {
      ActionIndex: 1,
      Category: 'Parameter',
      DefaultValue: 'american',
      ParameterKey: 'WFTextActionText',
      Text: 'Preferred odds format: american, fractional, or decimal',
    },
  ]
  return { serverUuid, formatUuid, actions, importQuestions }
}

/** Conditional block: uses Shortcut Input if passed (Share Sheet / Siri / CLI), otherwise asks via Siri voice/text. */
function queryInputBlock(prefix, promptText) {
  const groupUuid = makeUuid(`${prefix}:if-group`)
  const endUuid = makeUuid(`${prefix}:query-out`)
  const actions = [
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.conditional',
      WFWorkflowActionParameters: {
        GroupingIdentifier: groupUuid,
        WFControlFlowMode: 0,
        WFCondition: 100, // Has Any Value
        WFInput: {
          Type: 'Variable',
          Variable: {
            Value: { Type: 'ExtensionInput' },
            WFSerializationType: 'WFTextTokenAttachment',
          },
        },
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.gettext',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${prefix}:input-pass`),
        WFTextActionText: tokenString([extensionInputRef()]),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.conditional',
      WFWorkflowActionParameters: {
        GroupingIdentifier: groupUuid,
        WFControlFlowMode: 1, // Otherwise
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.ask',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${prefix}:ask`),
        WFInputType: 'Text',
        WFAskActionPrompt: promptText,
        WFAskActionDefaultAnswer: '',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.conditional',
      WFWorkflowActionParameters: {
        GroupingIdentifier: groupUuid,
        WFControlFlowMode: 2, // End If
        UUID: endUuid,
        CustomOutputName: 'Query',
      },
    },
  ]
  return { queryUuid: endUuid, actions }
}

function wrapWorkflow({ actions, importQuestions, glyph, minClientVersion = 900 }) {
  return {
    WFWorkflowMinimumClientVersion: minClientVersion,
    WFWorkflowMinimumClientVersionString: String(minClientVersion),
    WFWorkflowClientVersion: '3607.0.2',
    WFWorkflowIcon: {
      WFWorkflowIconStartColor: APPLE_GREEN_RGBA,
      WFWorkflowIconGlyphNumber: glyph,
    },
    WFWorkflowTypes: ['NCWidget', 'WatchKit'],
    WFWorkflowInputContentItemClasses: ['WFStringContentItem', 'WFRichTextContentItem'],
    WFWorkflowHasShortcutInputVariables: true,
    WFWorkflowHasOutputFallback: false,
    WFWorkflowImportQuestions: importQuestions,
    WFWorkflowActions: actions,
  }
}

function buildShowMeTheOdds() {
  const p = 'show-odds'
  const { serverUuid, formatUuid, actions: cfg, importQuestions } = configPrefix(p)
  const { queryUuid, actions: qBlock } = queryInputBlock(p, 'Which team, match, player, or sport?')
  const apiUuid = makeUuid(`${p}:api`)
  const spokenUuid = makeUuid(`${p}:spoken`)
  const cardUrlUuid = makeUuid(`${p}:card-url`)
  const cardImgUuid = makeUuid(`${p}:card-img`)

  const actions = [
    ...cfg,
    ...qBlock,
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.downloadurl',
      WFWorkflowActionParameters: {
        UUID: apiUuid,
        CustomOutputName: 'Odds Response',
        WFURL: tokenString([outputRef(serverUuid, 'Server URL'), '/api/siri/odds']),
        WFHTTPMethod: 'POST',
        WFHTTPBodyType: 'JSON',
        WFJSONValues: jsonDictField([
          ['query', [outputRef(queryUuid, 'Query')]],
          ['format', [outputRef(formatUuid, 'Odds Format')]],
        ]),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.getvalueforkey',
      WFWorkflowActionParameters: {
        UUID: spokenUuid,
        CustomOutputName: 'Spoken Odds',
        WFInput: outputAttachment(apiUuid, 'Odds Response'),
        WFDictionaryKey: 'spoken',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.getvalueforkey',
      WFWorkflowActionParameters: {
        UUID: cardUrlUuid,
        CustomOutputName: 'Card Image URL',
        WFInput: outputAttachment(apiUuid, 'Odds Response'),
        WFDictionaryKey: 'cardImageUrl',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.speaktext',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:speak`),
        WFText: tokenString([outputRef(spokenUuid, 'Spoken Odds')]),
        WFSpeakTextWait: false,
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.downloadurl',
      WFWorkflowActionParameters: {
        UUID: cardImgUuid,
        CustomOutputName: 'Odds Card',
        WFURL: tokenString([outputRef(cardUrlUuid, 'Card Image URL')]),
        WFHTTPMethod: 'GET',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.previewdocument',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:preview`),
        WFInput: outputAttachment(cardImgUuid, 'Odds Card'),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.output',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:out`),
        WFOutput: tokenString([outputRef(spokenUuid, 'Spoken Odds')]),
      },
    },
  ]

  return wrapWorkflow({ actions, importQuestions, glyph: 59771 })
}

function buildAskBet365AI() {
  const p = 'ask-ai'
  const { serverUuid, formatUuid, actions: cfg, importQuestions } = configPrefix(p)
  const { queryUuid, actions: qBlock } = queryInputBlock(p, 'Ask bet365 about any game, odds, live score, or payout:')
  const aiUuid = makeUuid(`${p}:askllm`)
  const apiUuid = makeUuid(`${p}:api`)
  const spokenUuid = makeUuid(`${p}:spoken`)
  const cardUrlUuid = makeUuid(`${p}:card-url`)
  const cardImgUuid = makeUuid(`${p}:card-img`)

  const actions = [
    ...cfg,
    ...qBlock,
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.askllm',
      WFWorkflowActionParameters: {
        UUID: aiUuid,
        CustomOutputName: 'Parsed Query JSON',
        WFLLMModel: 'Apple Intelligence',
        WFGenerativeResultType: 'Text',
        WFAllowWebSearch: false,
        FollowUp: false,
        WFLLMPrompt: tokenString([
          'Extract a single JSON object with only the relevant keys from this sports betting odds question: ',
          '{"intent":"odds|live|props|futures|boosts","team":"","player":"","league":"","sport":"","market":"moneyline|spread|total|btts","stake":0,"currency":"USD|GBP|EUR"}. ',
          'Return ONLY raw JSON with no markdown or commentary. Question: ',
          outputRef(queryUuid, 'Query'),
        ]),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.downloadurl',
      WFWorkflowActionParameters: {
        UUID: apiUuid,
        CustomOutputName: 'Odds Response',
        WFURL: tokenString([outputRef(serverUuid, 'Server URL'), '/api/siri/odds']),
        WFHTTPMethod: 'POST',
        WFHTTPBodyType: 'JSON',
        WFJSONValues: jsonDictField([
          ['query', [outputRef(queryUuid, 'Query')]],
          ['ai', [outputRef(aiUuid, 'Parsed Query JSON')]],
          ['format', [outputRef(formatUuid, 'Odds Format')]],
        ]),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.getvalueforkey',
      WFWorkflowActionParameters: {
        UUID: spokenUuid,
        CustomOutputName: 'Spoken Odds',
        WFInput: outputAttachment(apiUuid, 'Odds Response'),
        WFDictionaryKey: 'spoken',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.getvalueforkey',
      WFWorkflowActionParameters: {
        UUID: cardUrlUuid,
        CustomOutputName: 'Card Image URL',
        WFInput: outputAttachment(apiUuid, 'Odds Response'),
        WFDictionaryKey: 'cardImageUrl',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.speaktext',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:speak`),
        WFText: tokenString([outputRef(spokenUuid, 'Spoken Odds')]),
        WFSpeakTextWait: false,
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.downloadurl',
      WFWorkflowActionParameters: {
        UUID: cardImgUuid,
        CustomOutputName: 'Odds Card',
        WFURL: tokenString([outputRef(cardUrlUuid, 'Card Image URL')]),
        WFHTTPMethod: 'GET',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.previewdocument',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:preview`),
        WFInput: outputAttachment(cardImgUuid, 'Odds Card'),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.output',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:out`),
        WFOutput: tokenString([outputRef(spokenUuid, 'Spoken Odds')]),
      },
    },
  ]

  return wrapWorkflow({ actions, importQuestions, glyph: 61557, minClientVersion: 1113 })
}

function buildLiveScores() {
  const p = 'live-scores'
  const { serverUuid, formatUuid, actions: cfg, importQuestions } = configPrefix(p)
  const apiUuid = makeUuid(`${p}:api`)
  const spokenUuid = makeUuid(`${p}:spoken`)
  const cardUrlUuid = makeUuid(`${p}:card-url`)
  const cardImgUuid = makeUuid(`${p}:card-img`)

  const actions = [
    ...cfg,
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.downloadurl',
      WFWorkflowActionParameters: {
        UUID: apiUuid,
        CustomOutputName: 'Live Scores Response',
        WFURL: tokenString([outputRef(serverUuid, 'Server URL'), '/api/siri/odds']),
        WFHTTPMethod: 'POST',
        WFHTTPBodyType: 'JSON',
        WFJSONValues: jsonDictField([
          ['intent', ['live']],
          ['query', [extensionInputRef()]],
          ['format', [outputRef(formatUuid, 'Odds Format')]],
        ]),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.getvalueforkey',
      WFWorkflowActionParameters: {
        UUID: spokenUuid,
        CustomOutputName: 'Spoken Scores',
        WFInput: outputAttachment(apiUuid, 'Live Scores Response'),
        WFDictionaryKey: 'spoken',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.getvalueforkey',
      WFWorkflowActionParameters: {
        UUID: cardUrlUuid,
        CustomOutputName: 'Card Image URL',
        WFInput: outputAttachment(apiUuid, 'Live Scores Response'),
        WFDictionaryKey: 'cardImageUrl',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.speaktext',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:speak`),
        WFText: tokenString([outputRef(spokenUuid, 'Spoken Scores')]),
        WFSpeakTextWait: false,
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.downloadurl',
      WFWorkflowActionParameters: {
        UUID: cardImgUuid,
        CustomOutputName: 'Live Card',
        WFURL: tokenString([outputRef(cardUrlUuid, 'Card Image URL')]),
        WFHTTPMethod: 'GET',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.previewdocument',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:preview`),
        WFInput: outputAttachment(cardImgUuid, 'Live Card'),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.output',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:out`),
        WFOutput: tokenString([outputRef(spokenUuid, 'Spoken Scores')]),
      },
    },
  ]

  return wrapWorkflow({ actions, importQuestions, glyph: 59822 })
}

function buildInteractiveOdds() {
  const p = 'interactive-odds'
  const { serverUuid, formatUuid, actions: cfg, importQuestions } = configPrefix(p)
  const { queryUuid, actions: qBlock } = queryInputBlock(p, 'Which match, team, or sport?')
  const apiUuid = makeUuid(`${p}:api`)
  const spokenUuid = makeUuid(`${p}:spoken`)
  const webUrlUuid = makeUuid(`${p}:web-url`)

  const actions = [
    ...cfg,
    ...qBlock,
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.downloadurl',
      WFWorkflowActionParameters: {
        UUID: apiUuid,
        CustomOutputName: 'Odds Response',
        WFURL: tokenString([outputRef(serverUuid, 'Server URL'), '/api/siri/odds']),
        WFHTTPMethod: 'POST',
        WFHTTPBodyType: 'JSON',
        WFJSONValues: jsonDictField([
          ['query', [outputRef(queryUuid, 'Query')]],
          ['format', [outputRef(formatUuid, 'Odds Format')]],
        ]),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.getvalueforkey',
      WFWorkflowActionParameters: {
        UUID: spokenUuid,
        CustomOutputName: 'Spoken Odds',
        WFInput: outputAttachment(apiUuid, 'Odds Response'),
        WFDictionaryKey: 'spoken',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.getvalueforkey',
      WFWorkflowActionParameters: {
        UUID: webUrlUuid,
        CustomOutputName: 'Interactive Card URL',
        WFInput: outputAttachment(apiUuid, 'Odds Response'),
        WFDictionaryKey: 'cardWebUrl',
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.speaktext',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:speak`),
        WFText: tokenString([outputRef(spokenUuid, 'Spoken Odds')]),
        WFSpeakTextWait: false,
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.showwebpage',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:web`),
        WFURL: tokenString([outputRef(webUrlUuid, 'Interactive Card URL')]),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.output',
      WFWorkflowActionParameters: {
        UUID: makeUuid(`${p}:out`),
        WFOutput: tokenString([outputRef(spokenUuid, 'Spoken Odds')]),
      },
    },
  ]

  return wrapWorkflow({ actions, importQuestions, glyph: 59722 })
}

const PACKAGES = [
  { slug: 'show-me-the-odds', name: 'Show me the odds', build: buildShowMeTheOdds },
  { slug: 'ask-bet365-ai', name: 'Ask bet365 (Apple Intelligence)', build: buildAskBet365AI },
  { slug: 'live-scores', name: 'bet365 Live Scores', build: buildLiveScores },
  { slug: 'interactive-odds', name: 'bet365 Interactive Odds', build: buildInteractiveOdds },
]

function hasMacTools() {
  return process.platform === 'darwin' && existsSync('/usr/bin/plutil') && existsSync('/usr/bin/shortcuts')
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'bet365-shortcuts-'))
  let stale = false

  try {
    for (const pkg of PACKAGES) {
      const spec = pkg.build()
      const specText = JSON.stringify(spec, null, 2) + '\n'
      const specPath = path.join(OUT_DIR, `${pkg.slug}.spec.json`)
      const outShortcut = path.join(OUT_DIR, `${pkg.name}.shortcut`)

      if (checkOnly) {
        if (!existsSync(specPath) || readFileSync(specPath, 'utf8') !== specText) {
          console.error(`Stale or missing spec: ${specPath}`)
          stale = true
        }
        if (!existsSync(outShortcut) || readFileSync(outShortcut).length < 500) {
          console.error(`Missing or empty signed shortcut: ${outShortcut}`)
          stale = true
        }
        continue
      }

      writeFileSync(specPath, specText, 'utf8')

      if (hasMacTools()) {
        const unsignedPath = path.join(tmpDir, `${pkg.slug}.unsigned.shortcut`)
        const jsonPath = path.join(tmpDir, `${pkg.slug}.json`)
        writeFileSync(jsonPath, specText, 'utf8')
        execFileSync('/usr/bin/plutil', ['-convert', 'binary1', '-o', unsignedPath, jsonPath], { stdio: 'inherit' })
        execFileSync('/usr/bin/shortcuts', ['sign', '--mode', 'anyone', '--input', unsignedPath, '--output', outShortcut], {
          stdio: 'inherit',
        })
        const size = readFileSync(outShortcut).length
        console.log(`Signed: ${path.relative(ROOT, outShortcut)} (${size.toLocaleString('en-US')} bytes)`)
      } else {
        console.log(`Updated spec (macOS shortcuts signer unavailable here): ${path.relative(ROOT, specPath)}`)
      }
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true })
  }

  if (checkOnly) {
    if (stale) {
      console.error('Shortcuts are out of date. Run `npm run shortcuts` on macOS.')
      process.exit(1)
    }
    console.log(`Verified ${PACKAGES.length} bet365 Siri Shortcuts packages.`)
  }
}

main()
