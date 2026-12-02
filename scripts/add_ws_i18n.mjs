#!/usr/bin/env node
// ════════════════════════════════════════════════════════════════════
// add_ws_i18n.mjs — inserts the v5.31.x Workspace (ws.*) keys into all
// four locales (en, fr, sw, yo), right after the vfs.count line.
// Textual insertion keeps the existing file formatting untouched.
// Standing design rule: NO dash separators in any of the copy.
// ════════════════════════════════════════════════════════════════════
import { readFileSync, writeFileSync } from 'fs'

const KEYS = {
  'ws.title': {
    en: 'Kivora Workspace', fr: 'Kivora Workspace', sw: 'Kivora Workspace', yo: 'Kivora Workspace',
  },
  'ws.subtitle': {
    en: 'Your files, projects and work · persistent',
    fr: 'Vos fichiers, projets et travail · persistant',
    sw: 'Faili, miradi na kazi zako · inadumu',
    yo: 'Fáìlì, àwọn ìmọ̀sẹ́ àti iṣẹ́ rẹ · ń wà lágbe',
  },
  'ws.scope.chat': { en: 'This chat', fr: 'Ce chat', sw: 'Mazungumzo hii', yo: 'Ìjíròyìn yìí' },
  'ws.scope.all': { en: 'All chats', fr: 'Tous les chats', sw: 'Mazungumzo zote', yo: 'Ìjíròyìn gbogbo' },
  'ws.nav.overview': { en: 'Overview', fr: 'Aperçu', sw: 'Muhtasari', yo: 'Àkótán' },
  'ws.nav.files': { en: 'Files', fr: 'Fichiers', sw: 'Faili', yo: 'Fáìlì' },
  'ws.nav.projects': { en: 'Projects', fr: 'Projets', sw: 'Miradi', yo: 'Àwọn ìmọ̀sẹ́' },
  'ws.nav.tasks': { en: 'Tasks', fr: 'Tâches', sw: 'Majukumu', yo: 'Àwọn iṣẹ́' },
  'ws.nav.documents': { en: 'Documents', fr: 'Documents', sw: 'Nyaraka', yo: 'Àwọn ìwé' },
  'ws.nav.planner': { en: 'Planner', fr: 'Planificateur', sw: 'Mpangaji', yo: 'Olùṣètò' },
  'ws.back': { en: 'Back', fr: 'Retour', sw: 'Nyuma', yo: 'Padà' },
  'ws.save': { en: 'Save', fr: 'Enregistrer', sw: 'Hifadhi', yo: 'Fipamọ́' },
  'ws.saved': { en: 'Saved', fr: 'Enregistré', sw: 'Imehifadhiwa', yo: 'Ti fipamọ́' },
  'ws.saving': { en: 'Saving…', fr: 'Enregistrement…', sw: 'Inahifadhi…', yo: 'Ń fipamọ́…' },
  'ws.error': { en: 'Something went wrong', fr: 'Une erreur est survenue', sw: 'Kuna hitilafu', yo: 'Aṣìṣe kan ṣẹlẹ̀' },
  'ws.home.storage': {
    en: '{n} files · {size} stored',
    fr: '{n} fichiers · {size} stockés',
    sw: 'Faili {n} · {size} zimehifadhiwa',
    yo: 'Fáìlì {n} · {size} ti pamọ́',
  },
  'ws.home.create': { en: 'Create new', fr: 'Créer', sw: 'Tengeneza', yo: 'Ṣẹ́dá tuntun' },
  'ws.home.browse': { en: 'Browse files', fr: 'Parcourir', sw: 'Vinjari', yo: 'Ẹ̀rà wọ́n' },
  'ws.home.recent': { en: 'Recently accessed', fr: 'Accédés récemment', sw: 'Zilizofikiwa hivi karibuni', yo: 'Tí a kàn tuntun' },
  'ws.home.empty': {
    en: 'Your files will appear here. Upload a file or save something from Kivora Chat.',
    fr: 'Vos fichiers apparaîtront ici. Ajoutez un fichier ou enregistrez quelque chose depuis le chat Kivora.',
    sw: 'Faili zako zitaonekana hapa. Pakia faili au hafadhi kitu kutoka Kivora Chat.',
    yo: 'Àwọn fáìlì rẹ yóò hàn wònyí. Gbé fáìlì kalẹ̀ tàbí fi nǹkan pamọ́ láti Kivora Chat.',
  },
  'ws.home.hint': {
    en: 'Files the AI saves in your chats live here automatically.',
    fr: 'Les fichiers que l’IA enregistre dans vos chats arrivent ici automatiquement.',
    sw: 'Faili ambazo AI huhifadhi kwenye mazungumzo yako hupatikana hapa kiotomatiki.',
    yo: 'Àwọn fáìlì tí AI bá pamọ́ nínú ìjíròyìn rẹ wà níbí láàìrò̀yè.',
  },
  'ws.files.newFolder': { en: 'New folder', fr: 'Nouveau dossier', sw: 'Folda mpya', yo: 'Fóòdù tuntun' },
  'ws.files.upload': { en: 'Upload', fr: 'Ajouter', sw: 'Pakia', yo: 'Gbé kalẹ̀' },
  'ws.files.select': { en: 'Select', fr: 'Sélectionner', sw: 'Chagua', yo: 'Yàn' },
  'ws.files.selectOff': { en: 'Done', fr: 'Terminé', sw: 'Nimaliza', yo: 'Tán' },
  'ws.files.trash': { en: 'Trash', fr: 'Corbeille', sw: 'Zimezwa', yo: 'Pòkú' },
  'ws.files.trashEmpty': { en: 'Nothing in the trash.', fr: 'La corbeille est vide.', sw: 'Zimezwa ni tupu.', yo: 'Pòkú naa gan.' },
  'ws.files.trashHint': {
    en: 'Deleted files wait here. Restore them anytime.',
    fr: 'Les fichiers supprimés attendent ici. Restaurez les à tout moment.',
    sw: 'Faili zilizofutwa husubiri hapa. Zirejesha wakati wowote.',
    yo: 'Àwọn fáìlì tí a pare wà níbí. Padà mú wọ́n nígbà kpọ́kànkọ́.',
  },
  'ws.files.emptyTrash': { en: 'Empty trash', fr: 'Vider la corbeille', sw: 'Futa zimezwa', yo: 'Fọ pòkú' },
  'ws.files.restore': { en: 'Restore', fr: 'Restaurer', sw: 'Rejesha', yo: 'Padà mú' },
  'ws.files.deleteForever': { en: 'Delete forever', fr: 'Supprimer définitivement', sw: 'Futa kabisa', yo: 'Pare lágbara' },
  'ws.files.search': { en: 'Search files…', fr: 'Rechercher des fichiers…', sw: 'Tafuta faili…', yo: 'Ṣàwárí fáìlì…' },
  'ws.files.root': { en: 'All files', fr: 'Tous', sw: 'Zote', yo: 'Gbogbo' },
  'ws.files.folderCount': { en: '{n} items', fr: '{n} éléments', sw: 'Vipenge {n}', yo: 'Nǹkan {n}' },
  'ws.files.deletedAt': { en: 'deleted {time}', fr: 'supprimé {time}', sw: 'kufutwa {time}', yo: 'tí a pare {time}' },
  'ws.files.kind_all': { en: 'All', fr: 'Tout', sw: 'Zote', yo: 'Gbogbo' },
  'ws.files.kind_doc': { en: 'Docs', fr: 'Docs', sw: 'Nyaraka', yo: 'Ìwé' },
  'ws.files.kind_image': { en: 'Images', fr: 'Images', sw: 'Picha', yo: 'Àwòrán' },
  'ws.files.kind_code': { en: 'Code', fr: 'Code', sw: 'Kodi', yo: 'Kọ̀dù' },
  'ws.files.kind_other': { en: 'Other', fr: 'Autres', sw: 'Nyingine', yo: 'Òmíràn' },
  'ws.files.sort': { en: 'Sort', fr: 'Trier', sw: 'Panga', yo: 'Ṣètò' },
  'ws.files.sortRecent': { en: 'Recent', fr: 'Récent', sw: 'Hivi karibuni', yo: 'Tuntun' },
  'ws.files.sortName': { en: 'Name', fr: 'Nom', sw: 'Jina', yo: 'Orúkọ' },
  'ws.files.sortSize': { en: 'Size', fr: 'Taille', sw: 'Ukubwa', yo: 'Búọ́dù' },
  'ws.files.starred': { en: 'Starred', fr: 'Favoris', sw: 'Nyota', yo: 'Ìfẹ́ràn' },
  'ws.files.unstarred': { en: 'Star removed', fr: 'Favori retiré', sw: 'Nyota imeondolewa', yo: 'Ìfẹ́ràn ti yọ' },
  'ws.files.folderCreated': { en: 'Folder created', fr: 'Dossier créé', sw: 'Folda imeundwa', yo: 'Fóòdù ti ṣẹ́dá' },
  'ws.files.renamed': { en: 'File renamed', fr: 'Fichier renommé', sw: 'Jina libadilishwa', yo: 'Orúkọ ti yí padà' },
  'ws.files.moved': { en: 'File moved', fr: 'Fichier déplacé', sw: 'Faili imehamishwa', yo: 'Fáìlì ti gbé lọ' },
  'ws.files.nameTaken': {
    en: 'A file with that name exists there',
    fr: 'Un fichier porte déjà ce nom',
    sw: 'Faili na jina hilo lipo',
    yo: 'Fáìlì kan wà ní orúkọ yìí tẹ́lẹ̀',
  },
  'ws.files.badFolder': {
    en: 'That folder name is not allowed',
    fr: 'Ce nom de dossier n’est pas autorisé',
    sw: 'Jina hilo la folda haliruhusiwa',
    yo: 'Orúkọ fóòdù yìí kò gbà',
  },
  'ws.files.uploaded': { en: '{n} files uploaded', fr: '{n} fichiers ajoutés', sw: 'Faili {n} zimewekwa', yo: 'Fáìlì {n} ti gbé kalẹ̀' },
  'ws.files.uploadSkipped': {
    en: '{n} skipped (too large)',
    fr: '{n} ignorés (trop grands)',
    sw: '{n} zimepuuzwa (kubwa mno)',
    yo: '{n} ti fọ̀ (tọ́ jùlọ)',
  },
  'ws.files.deleted': { en: 'Moved to trash', fr: 'Déplacé vers la corbeille', sw: 'Imehamishwa kwenye zimezwa', yo: 'Gbé sí pòkú' },
  'ws.files.purged': { en: 'Deleted forever', fr: 'Supprimé définitivement', sw: 'Imefutwa kabisa', yo: 'Tí a pare lágbara' },
  'ws.files.restored': { en: 'File restored', fr: 'Fichier restauré', sw: 'Faili imerejeshwa', yo: 'Fáìlì ti padà wọ́' },
  'ws.files.trashEmptied': { en: 'Trash emptied', fr: 'Corbeille vidée', sw: 'Zimezwa imefutwa', yo: 'Pòkú ti fọ' },
  'ws.files.empty': {
    en: 'Your files will appear here. Upload a file or save something from Kivora Chat.',
    fr: 'Vos fichiers apparaîtront ici. Ajoutez un fichier ou enregistrez quelque chose depuis le chat Kivora.',
    sw: 'Faili zako zitaonekana hapa. Pakia faili au hafadhi kitu kutoka Kivora Chat.',
    yo: 'Àwọn fáìlì rẹ yóò hàn wònyí. Gbé fáìlì kalẹ̀ tàbí fi nǹkan pamọ́ láti Kivora Chat.',
  },
  'ws.files.emptySearch': {
    en: 'No files match your search.',
    fr: 'Aucun fichier ne correspond à votre recherche.',
    sw: 'Hakuna faili inayolingana na utafutaji wako.',
    yo: 'Kò sí fáìlì tí ó bá àwárí rẹ mu.',
  },
  'ws.files.selected': { en: '{n} selected', fr: '{n} sélectionnés', sw: '{n} zimechaguliwa', yo: 'Tí a yàn {n}' },
  'ws.files.deleteConfirm': { en: 'Move to trash?', fr: 'Déplacer vers la corbeille ?', sw: 'Hamishia zimezwa?', yo: 'Gbé sí pòkú?' },
  'ws.files.deleteForeverConfirm': { en: 'Delete forever?', fr: 'Supprimer définitivement ?', sw: 'Futa kabisa?', yo: 'Pare lágbara?' },
  'ws.files.emptyTrashConfirm': { en: 'Empty the trash?', fr: 'Vider la corbeille ?', sw: 'Futa zimezwa?', yo: 'Fọ pòkú?' },
  'ws.files.deleteBody': {
    en: '{n} file(s). You can restore from Trash.',
    fr: '{n} fichier(s). Restauration possible depuis la corbeille.',
    sw: 'Faili {n}. Unaweza kurejesha kutoka zimezwa.',
    yo: 'Fáìlì {n}. O lè padà mú wọ́n láti pòkú.',
  },
  'ws.files.movePlaceholder': {
    en: 'Target folder, e.g. projects',
    fr: 'Dossier cible, ex. projets',
    sw: 'Folda lengwa, mf. miradi',
    yo: 'Fóòdù ayàn, àpẹẹrẹ projects',
  },
  'ws.files.folderPlaceholder': { en: 'Folder name', fr: 'Nom du dossier', sw: 'Jina la folda', yo: 'Orúkọ fóòdù' },
  'ws.preview.title': { en: 'Preview', fr: 'Aperçu', sw: 'Onyesha', yo: 'Ìfihàn' },
  'ws.preview.binary': {
    en: 'This file type cannot be previewed. Download it to open it on your device.',
    fr: 'Ce type de fichier ne peut pas être prévisualisé. Téléchargez le pour l’ouvrir sur votre appareil.',
    sw: 'Aina hii ya faili haiwezi kuonyeshwa. Ipakue ili kuifungua kwenye kifaa chako.',
    yo: 'Ìrakò fáìlì yìí kò lè fi hàn. Gbé wọ́n kalẹ̀ kí o le ṣí wọ́n.',
  },
  'ws.preview.truncated': {
    en: 'Only the first 4000 lines are shown. Download for the full file.',
    fr: 'Seules les 4000 premières lignes sont affichées. Téléchargez pour le fichier complet.',
    sw: 'Mistari 4000 ya kwanza tu imeonyeshwa. Pakua kupata faili kamili.',
    yo: 'Àwọn ìlà 4000 àkọ́kọ́ nìkan ni a fi hàn. Gbé wọ́n kalẹ̀ fún gbogbo rẹ̀.',
  },
}

const ORDER = ['en.json', 'fr.json', 'sw.json', 'yo.json']
const DIR = '/home/z/my-project/kivora/lib/i18n'

for (const f of ORDER) {
  const p = `${DIR}/${f}`
  const lines = readFileSync(p, 'utf8').split('\n')
  const idx = lines.findIndex((l) => l.includes('"vfs.count"'))
  if (idx < 0) { console.error('vfs.count anchor not found in', f); process.exit(1) }
  const lang = f.replace('.json', '')
  const block = Object.entries(KEYS).map(([k, v]) => `  "${k}": ${JSON.stringify(v[lang])},`)
  // skip keys already present (idempotent)
  const existing = new Set(lines.filter((l) => l.match(/^\s*"(ws\.[a-zA-Z_.]+)"\s*:/)).map((l) => l.match(/"(ws\.[a-zA-Z_.]+)"\s*:/)[1]))
  const fresh = block.filter((l) => !existing.has(l.match(/"(ws\.[a-zA-Z_.]+)"\s*:/)[1]))
  lines.splice(idx + 1, 0, ...fresh)
  writeFileSync(p, lines.join('\n'))
  console.log(`OK ${f}: +${fresh.length} keys (${existing.size} already present)`)
}
console.log('DONE')
