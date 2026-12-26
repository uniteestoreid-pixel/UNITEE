const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

for (const file of ['index.html', 'styles.css', 'script.js', 'cloud.js', 'config.js', 'build-config.cjs', 'package.json', 'accessories.js', 'delivery.js', 'invoice.js', 'prompts.js', 'latar.js', 'supabase/migrations/20261222074731_ui_text_overrides_editor.sql', 'supabase/migrations/20261222073551_prompt_library_admin_console.sql', 'supabase/migrations/20261222073854_prompt_admin_multi_admin_update_policy.sql', 'supabase/migrations/20261031111600_add_accessory_spk_module.sql', 'supabase/migrations/20261111034000_add_delivery_note_module.sql', 'supabase/migrations/20261111040000_add_delivery_note_logo_selection.sql', 'supabase/migrations/20261209025505_limit_spk_save_row_lock_wait.sql', 'supabase/migrations/20261209030104_guard_spk_save_concurrency.sql', 'supabase/migrations/20261209030515_enforce_advisory_lock_in_legacy_spk_saves.sql', 'supabase/migrations/20261209030900_export_workspace_spk_counters.sql', 'supabase/migrations/20261210093000_add_design_order_invoice_module.sql', 'supabase/migrations/20261210101000_add_design_invoice_logo_snapshot.sql', 'supabase/migrations/20261210103000_add_design_invoice_sequential_numbers.sql', 'supabase/migrations/20261210104000_fix_design_invoice_counter_upsert_alias.sql', 'supabase/migrations/20261210105000_seed_design_invoice_counter_from_legacy_records.sql', '.github/workflows/deploy-pages.yml']) {
  assert.ok(fs.existsSync(path.join(root, file)), 'Missing required file: ' + file);
}

const html = read('index.html');
const css = read('styles.css');
const script = read('script.js');
const cloud = read('cloud.js');
const accessories = read('accessories.js');
const delivery = read('delivery.js');
const invoice = read('invoice.js');
const prompts = read('prompts.js');
const latar = read('latar.js');
const invoiceNumberMigration = read('supabase/migrations/20261210103000_add_design_invoice_sequential_numbers.sql');
const invoiceCounterFixMigration = read('supabase/migrations/20261210104000_fix_design_invoice_counter_upsert_alias.sql');
const invoiceCounterSeedMigration = read('supabase/migrations/20261210105000_seed_design_invoice_counter_from_legacy_records.sql');
const accessoryMigration = read('supabase/migrations/20261031111600_add_accessory_spk_module.sql');
const deliveryMigration = read('supabase/migrations/20261111034000_add_delivery_note_module.sql');
const deliveryLogoMigration = read('supabase/migrations/20261111040000_add_delivery_note_logo_selection.sql');
const saveLockMigration = read('supabase/migrations/20261209025505_limit_spk_save_row_lock_wait.sql');
const guardedSaveMigration = read('supabase/migrations/20261209030104_guard_spk_save_concurrency.sql');
const legacyGuardMigration = read('supabase/migrations/20261209030515_enforce_advisory_lock_in_legacy_spk_saves.sql');
const counterBackupMigration = read('supabase/migrations/20261209030900_export_workspace_spk_counters.sql');
const config = read('config.js');
const build = read('build-config.cjs');
const deployWorkflow = read('.github/workflows/deploy-pages.yml');
const migration = read('supabase/migrations/20261028074039_initial_spk_generator_schema.sql');
assert.match(saveLockMigration, /ALTER FUNCTION public\.save_spk\(jsonb\) SET lock_timeout = '5s'/,
  'SPK save RPC must fail fast rather than hold PostgREST connections in a row-lock queue');
assert.match(guardedSaveMigration, /CREATE OR REPLACE FUNCTION public\.save_spk_guarded\(p_payload jsonb\)/i,
  'New SPK saves must use the guarded database RPC');
assert.match(guardedSaveMigration, /pg_try_advisory_xact_lock\([\s\S]*hashtextextended\(v_workspace_id::text \|\| ':' \|\| v_id, 0\)/i,
  'Database must acquire a non-blocking advisory lock for each workspace/SPK pair');
assert.match(guardedSaveMigration, /RETURN public\.save_spk\(p_payload\)/i,
  'Guarded save must retain the existing validated SPK save transaction');

assert.match(legacyGuardMigration, /CREATE OR REPLACE FUNCTION public\.save_spk\(p_payload jsonb\)/i,
  'The legacy save_spk RPC must be guarded for already-open clients');
assert.match(legacyGuardMigration, /pg_try_advisory_xact_lock\([\s\S]*hashtextextended\(v_workspace_id::text \|\| ':' \|\| v_id, 0\)/i,
  'The original save RPC must reject concurrent edits to the same workspace/SPK pair without waiting');
assert.match(legacyGuardMigration, /CREATE OR REPLACE FUNCTION public\.save_spk_guarded\(p_payload jsonb\)[\s\S]*RETURN public\.save_spk\(p_payload\)/i,
  'The guarded client RPC must delegate to the legacy save function so both paths share one lock');

// SPK form validation and export-feedback regressions.
assert.match(script, /if \(orderDate && deadline && deadline < orderDate\)/,
  'Deadline must not be earlier than the order date');
assert.match(script, /const invalidSize = \$\$\("\.size"\)\.find/,
  'Invalid fractional and negative size quantities must be detected explicitly');
assert.match(script, /classList\.toggle\("size-input-invalid", invalid\)/,
  'Invalid size inputs must remain visible as errors instead of silently becoming zero');
assert.match(script, /async function printCurrentSpk\(button\)\s*\{\s*const validationError = validateForm\(\);[\s\S]*?toast\(validationError, "error"\)/,
  'Print and PDF must explain validation errors before starting the print flow');
assert.match(script, /\$\("#jpgBtn"\)\.addEventListener\("click",[\s\S]*?const validationError = validateForm\(\);[\s\S]*?toast\(validationError, "error"\)/,
  'JPG export must explain validation errors before starting the export flow');
assert.doesNotMatch(script, /if \(!Number\.isSafeInteger\(Number\(input\.value\)\) \|\| Number\(input\.value\) < 0\) input\.value = "0"/,
  'Changing an invalid size input must not silently overwrite it with zero');
assert.match(css, /\[hidden\]\s*\{\s*display:\s*none !important;/,
  'Native hidden attributes must take precedence over generic input display rules');
assert.doesNotMatch(html, /id="customer"[^>]*value="unitee"|id="order"[^>]*value="Diponegoro"|id="material"[^>]*value="Emblos"|id="colour"[^>]*value="Hitam"/,
  'A new SPK must not begin with sample order data');
assert.match(html, /src="assets\/unitee-logo\.png"/,
  'Accessory SPK must use the logo bundled with the website');
assert.doesNotMatch(html, /cdn\.phototourl\.com/,
  'Accessory SPK must not depend on the third-party logo host');
assert.match(build, /assets\/unitee-logo\.png/,
  'Static production builds must include the locally bundled accessory logo');
assert.match(build, /fs\.mkdirSync\(path\.dirname\(target\), \{ recursive: true \}\)/,
  'Static builds must create nested asset directories before copying files');

const pkg = JSON.parse(read('package.json'));

const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.ok(ids.length > 0, 'No HTML element IDs found');
assert.equal(new Set(ids).size, ids.length, 'Duplicate HTML IDs found');

assert.match(html, /id="spkPageTab"/);
assert.match(html, /id="accessoryPageTab"/);
assert.match(html, /id="accessoryPage"/);
assert.match(html, /id="deliveryPageTab"/);
assert.match(html, /id="promptPageTab"/, 'Prompt Kebutuhan must be available in the main navigation');
assert.match(html, /id="promptAddBtn"/, 'Prompt Kebutuhan must expose an add-prompt action to admins');
assert.match(html, /id="promptEditToggleBtn"/, 'Prompt Kebutuhan must expose an edit mode action to admins');
assert.match(html, /id="promptEditorDialog"/, 'Prompt Kebutuhan must provide an inline prompt editor dialog');
assert.match(prompts, /cloudContext\(\)/, 'Prompt management must require an active admin workspace');
assert.match(prompts, /\.from\("prompt_library_items"\)[\s\S]*?\.insert\(/, 'Admins must be able to add workspace prompt records');
assert.match(prompts, /\.from\("prompt_library_items"\)[\s\S]*?\.update\(/, 'Admins must be able to edit workspace prompt records');
assert.match(prompts, /promptEditMode/, 'Prompt cards must support the admin edit mode');

assert.ok(css.includes('UNITEE Red / Black theme from UNITEE-animasi reference'), 'UNITEE red/black visual theme must be included');
assert.match(deployWorkflow, /name: github-pages-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}/, 'GitHub Pages artifact names must be unique per workflow attempt');
assert.match(deployWorkflow, /artifact_name: github-pages-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}/, 'GitHub Pages deploy must select the artifact from the same run attempt');
assert.ok(css.includes('UNITEE shared module theme alignment'), 'Accessory, delivery and invoice modules must share the refreshed UNITEE theme');
assert.ok(css.includes('UNITEE document identity — screen preview and A4 print'), 'All printable documents must use the UNITEE document identity');
assert.ok(css.includes('UNITEE RED DOMINANT — keep every document page white'), 'All documents must use red as the dominant brand color on white paper');
assert.match(css, /#spk \.section-title\s*\{[^}]*background: #c8102e !important/s, 'Main SPK section bars must be red');
assert.match(css, /\.accessory-document-section h3\s*\{[^}]*background: #c8102e !important/s, 'Accessory section bars must be red');
assert.match(css, /\.delivery-print-table th\s*\{[^}]*background: #c8102e !important/s, 'Delivery table headings must be red');
assert.match(css, /\.purchase-summary-table thead th\s*\{[^}]*background: #c8102e !important/s, 'Purchase summary table headings must be red');
assert.match(css, /body\.invoice-mode \.purchase-summary-frame\s*\{\s*background: #ffffff !important/, 'Purchase summary print background must remain white');
assert.ok(html.includes('styles.css?v=20261226-unitee-red-dominant-v1'), 'Main page must load the red-dominant UNITEE theme');
assert.match(css, /body\.accessory-mode \.accessory-document-section > h3[\s\S]*?background: #c8102e !important/, 'Accessory print section headings must use the red UNITEE bar');
assert.match(css, /body\.delivery-mode \.delivery-print-table thead[\s\S]*?background: #c8102e !important/, 'Delivery print table headings must use the UNITEE red bar');
assert.match(css, /body\.invoice-mode \.purchase-summary-table thead th[\s\S]*?background: #c8102e !important/, 'Purchase summary print table headings must use the UNITEE red bar');
assert.match(css, /#spk \.document-header[\s\S]*?border-bottom: 3px solid #c8102e !important/, 'Main SPK print header must use the UNITEE red accent');
assert.match(css, /@page accessory-a4 \{ size: A4 portrait; margin: 10mm; \}/, 'Accessory A4 page geometry must remain unchanged');
assert.match(css, /@page delivery-a4 \{ size: A4 portrait; margin: 0; \}/, 'Delivery A4 page geometry must remain unchanged');
assert.match(css, /@page invoice-a4 \{ size:210mm 297mm; margin:10mm; \}/, 'Purchase summary A4 page geometry must remain unchanged');
assert.ok(html.includes('styles.css?v=20261226-unitee-documents-print-v1'), 'Main page must load the UNITEE document and print theme');
assert.match(html, /class="delivery-item-head"[^>]*><span aria-hidden="true"><\/span><span>Nama barang<\/span><span>Jumlah<\/span><span>Keterangan<\/span>/, 'Delivery item labels must include the row-number spacer');
assert.match(css, /\.delivery-item-head\s*\{[^}]*grid-template-columns:\s*24px minmax\(0, 1\.45fr\) minmax\(70px, \.48fr\) minmax\(0, 1fr\)/s, 'Delivery item labels must align with the four-column data rows');
assert.ok(css.includes('.accessory-editor-card') && css.includes('.delivery-editor-card') && css.includes('.invoice-editor-card'), 'All secondary modules must use matching editor card styles');
assert.match(html, /<aside class="accessory-side">[\s\S]*?<\/aside>\s*<section class="accessory-history-card">/, 'Accessory archive must sit below the editor and preview columns');
assert.match(css, /\.accessory-history-card\s*\{\s*grid-column:\s*1 \/ -1;/, 'Accessory archive must span the full layout width');
assert.match(css, /\.accessory-history\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/, 'Accessory archive entries must use a responsive two-column list');
assert.ok(css.includes('.accessory-section-head') && css.includes('.delivery-section-head') && css.includes('.invoice-section-head'), 'All secondary modules must use matching section header styles');
assert.ok(css.includes('grid-template-columns: minmax(360px, 440px) minmax(0, 1fr)'), 'Secondary modules must share the main SPK form and preview proportions');
assert.ok(css.includes('box-shadow: 6px 6px 0 #111111'), 'Secondary module cards must use the bold black card shadow');
assert.ok(css.includes('@media screen') && css.includes('@media print'), 'Secondary module theme must remain separate from print styling');
assert.ok(html.includes('src="latar.js?v=2"'), 'The main page must load apparel ornaments');
assert.ok(build.includes("'latar.js'"), 'The production build must include the ornament script');
assert.ok(latar.includes('latar-ornamen') && latar.includes('pointermove'), 'The apparel ornament script must render and respond to pointer movement');
assert.ok(css.includes('#latar-ornamen svg') && css.includes('unitee-ornamen-melayang'), 'Apparel ornament styling and motion must be included');
assert.ok(css.includes('.app .editor .panel > .panel-head') && css.includes('position: sticky'), 'The editor panel heading and sticky preview refinements must be included');
assert.ok(css.includes('body::before') && css.includes('content: none !important'), 'The previous diagonal stripe background must be disabled for the ZIP ornament theme');
assert.ok(css.includes('@keyframes unitee-latar'), 'Animated diagonal background must be included');
assert.ok(css.includes('prefers-reduced-motion: reduce'), 'Animation must respect reduced-motion accessibility');
assert.ok(css.includes('@media print') && css.includes('body::before'), 'Animated background must not appear in print output');
assert.ok(html.includes('styles.css?v=20261226-unitee-documents-print-v1'), 'Main page must load the refreshed theme stylesheet');

assert.match(html, /id="promptPage"/, 'Prompt Kebutuhan page must exist');
assert.ok(html.includes('src="prompts.js?v=20261226-prompt-admin-inline-v2"'), 'Prompt library module must use a versioned asset URL');
assert.match(prompts, /DecompressionStream\("gzip"\)/, 'Prompt library must decode its bundled source content');
assert.match(prompts, /Salin Prompt/, 'Every prompt must have a copy action');
assert.match(prompts, /aria-readonly/, 'Prompt content must be displayed as read-only text');

assert.match(html, /src="prompts.js\?v=20261226-prompt-admin-inline-v2"/, 'Prompt reader must use the workspace-aware module');
assert.match(prompts, /from\("prompt_library_items"\)/, 'Prompt reader must load shared workspace content');

assert.match(read("supabase/migrations/20261222074731_ui_text_overrides_editor.sql"), /enable row level security/i, 'UI text override table must have RLS enabled');
assert.ok(read("supabase/migrations/20261222074731_ui_text_overrides_editor.sql").includes('private.is_workspace_admin(workspace_id)'), 'Only workspace admins may edit UI text overrides');
assert.match(read("supabase/migrations/20261222073551_prompt_library_admin_console.sql"), /enable row level security/i, 'Prompt library table must have RLS enabled');
assert.match(read("supabase/migrations/20261222073551_prompt_library_admin_console.sql"), /private\.is_workspace_admin\(workspace_id\)/, 'Prompt writes must be protected by workspace-admin policies');

assert.match(html, /id="deliveryPage"/);
assert.match(html, /src="delivery\.js/);
assert.match(html, /src="accessories\.js"/);
assert.ok(html.includes('src="invoice.js?v=20261216-purchase-summary-totalqty-v3"'), 'Invoice module must use the current cache version');
assert.ok(html.includes('href="styles.css?v=20261226-unitee-documents-print-v1"'), 'Invoice layout stylesheet must use the current cache version');
assert.match(html, /A4 · Portrait/, 'Invoice preview must identify the portrait page orientation');
assert.ok(script.includes('2: "VENTURO", 3: "RYTMO", 4: "FORME"'), 'SPK logo slots must map Venturo and Forme to the corrected slots');
assert.match(css, /@page invoice-a4\s*\{\s*size:\s*210mm 297mm;/,
  'Invoice print page must use exact A4 portrait dimensions');
assert.match(css, /body\.invoice-mode #invoiceDocument[\s\S]*?width:\s*210mm !important;/,
  'Invoice document must use full A4 portrait width');
assert.match(css, /@page invoice-a4\s*\{\s*size:\s*210mm 297mm;\s*margin:\s*0;\s*\}/,
  'Final invoice page rule must override earlier settings with A4 portrait');
assert.match(css, /body\.invoice-mode \.invoice-page-frame\s*\{[\s\S]*?height:\s*148\.5mm !important;[\s\S]*?border:\s*1\.2px solid #111 !important;/,
  'Invoice frame must occupy only the upper half of the A4 page');
assert.match(css, /body\.invoice-mode #invoiceDocument\s*\{[\s\S]*?height:\s*297mm !important;/,
  'Invoice document keeps the complete A4 portrait sheet so the lower half stays blank');
assert.match(html, /A4 · Portrait/, 'Invoice preview must identify the portrait page orientation');
assert.match(invoice, /const TABLE = "design_invoice_records"/);
assert.match(invoiceNumberMigration, /create table if not exists public\.design_invoice_number_counters/,
  'Sequential invoice numbering must have a workspace counter table');
assert.match(invoiceCounterFixMigration, /set last_seq = counter_row\.last_seq \+ 1/,
  'Counter upsert must increment through the target alias');
assert.match(invoice, /client\.rpc\("next_design_invoice_number"/,
  'Invoice numbers must be reserved sequentially by the workspace database');
assert.match(invoice, /String\(nextSequence\)\.padStart\(6, "0"\)/,
  'Local invoice numbers must be padded to six digits');
assert.ok(invoice.includes('if (!/^UCA\\/\\d{8}\\/\\d{6}$/.test(invoiceNo))'),
  'Invoice numbers must use UCA/date/six-digit format');
assert.match(invoiceCounterSeedMigration, /100000 \+ \([\s\S]*?count\(\*\)::integer/,
  'Initial counter must include legacy invoices in the sequence');
assert.match(invoice, /nextInvoiceNumber|LOCAL_COUNTER_KEY|makeLocalInvoiceNo/,
  'Local invoice mode must also maintain a six-digit sequential counter');
assert.match(invoice, /const LOGO_STORAGE_KEY = "spk_generator_logos_v1"/,
  'Invoice must reuse the logo slots managed by the SPK module');
assert.match(html, /id="invLogoSelect"/, 'Invoice must provide a selector for SPK logos');
assert.match(html, /class="purchase-summary-header"/, 'The printout must use a simple purchase summary heading');
assert.match(html, /class="[^"]*purchase-summary-table/, 'The printout must be a purchase detail table');
assert.match(html, /TOTAL PEMBELIAN/, 'The purchase table must show one final purchase total');
assert.match(html, /id="invPreviewTotalQty"/, 'Printed purchase table must show the sum of all item quantities');
assert.match(html, /id="invoiceEditTotalQty"/, 'Purchase editor must show the sum of all item quantities');
assert.match(html, /TOTAL QTY/, 'Purchase summary must label the aggregate quantity');
assert.match(invoice, /const totalQuantity = items\.reduce\(\(sum, item\) => sum \+ \(Number\(item\.quantity\) \|\| 0\), 0\)/,
  'Total quantity must be calculated from all purchase item rows');
assert.match(invoice, /Number\.isSafeInteger\(totals\.totalQuantity\)/,
  'Total quantity must be validated as a safe integer');
assert.match(invoice, /row\.dataset\.quantityTouched = "true"/, 'Editing a quantity-only invoice row must mark it as intentionally entered');
assert.match(invoice, /!description && rawPrice === "" && !quantityWasEdited/, 'A quantity-edited row must not be silently skipped during invoice validation');
assert.match(html, /<h2>Data Pembelian<\/h2>/, 'The editor must use a purchase-only data heading');
assert.match(html, /Tanggal Pembelian<input id="invDate"/, 'The purchase editor must retain purchase date');
assert.match(html, /Nama Customer[\s\S]*?id="invCustomer"/, 'The purchase editor must retain customer name');
assert.match(html, /purchase-summary-legacy-fields" hidden/, 'Legacy invoice data fields must remain hidden but available for archive compatibility');
assert.doesNotMatch(html, /Metode pembayaran|Sales \/ admin|Nomor telepon|Uang muka \/ DP|Catatan internal|Informasi rekening/, 'Invoice-only metadata must not appear in the purchase editor');
assert.match(html, /Diskon \(opsional, Rp\)/, 'Purchase editor may retain an optional discount');
assert.match(html, /TOTAL PEMBELIAN/, 'Purchase editor must show the consolidated purchase total');
assert.doesNotMatch(html, /<div class="invoice-document-type">INVOICE<\/div>/, 'The purchase summary must not render an invoice heading');
assert.match(invoice, /selected_logo_storage_path/,
  'Saved invoices must retain the selected logo storage path');
assert.doesNotMatch(invoice, /Pilih logo dari daftar logo SPK/,
  'Purchase summary save and print must not require a logo');
assert.match(invoice, /function payload\(items, totals, context, selectedLogo\)/,
  'Invoice payload must receive the selected logo rather than read an undefined variable');
assert.match(invoice, /payload\(validated\.items, validated\.totals, context, validated\.selectedLogo\)/,
  'Saving must pass the logo validated with the invoice');
assert.doesNotMatch(invoice, /data-invoice-field="unit"|const unit = get\("unit"\)|item\.unit \|\| "Desain"/,
  'Invoice items must not include a separate unit field');
assert.doesNotMatch(html, /<span>Satuan<\/span>/,
  'Invoice form must not display the Satuan column');
assert.doesNotMatch(css, /body:not\(\.accessory-mode\):not\(\.delivery-mode\) \.app\s*\{/,
  'Generic SPK print layout must not apply to invoice mode');
assert.match(css, /body:not\(\.accessory-mode\):not\(\.delivery-mode\):not\(\.invoice-mode\) \.app\s*\{/,
  'Generic SPK print layout must explicitly exclude invoice mode');
assert.match(css, /body\.invoice-mode \.app,[\s\S]*?body\.invoice-mode #spk,[\s\S]*?\{\s*display:\s*none !important;\s*visibility:\s*hidden !important;/,
  'Invoice print must explicitly suppress the application and production SPK document');
assert.match(invoice, /grand_total/);
assert.match(css, /@page invoice-a4\s*\{\s*size:\s*210mm 297mm;/,
  'Invoice must print on A4 portrait pages');
assert.match(css, /body\.invoice-mode \.invoice-page-frame[\s\S]*?width:\s*210mm !important;[\s\S]*?height:\s*297mm !important;/,
  'Invoice print must fill one bordered A4 portrait page');
assert.match(css, /body\.invoice-mode #invoiceDocument[\s\S]*?width:\s*210mm !important;[\s\S]*?height:\s*297mm !important;/,
  'Invoice document width and height must match A4 portrait');
assert.match(invoice, /window\.SpkInvoice = \{ importRecords, exportLocalRecords, refresh: loadRecords \}/);
assert.ok(pkg.scripts?.check?.includes('node --check invoice.js'), 'The invoice module must be syntax-checked');
const selectorIds = source => [...source.matchAll(/\$\(\s*["']#([\w-]+)["']\s*\)/g)].map(match => match[1]);
const availableIds = new Set(ids);
const missingSelectors = [...new Set([...selectorIds(script), ...selectorIds(cloud), ...selectorIds(accessories), ...selectorIds(delivery), ...selectorIds(invoice)])]
  .filter(id => !availableIds.has(id));
assert.deepEqual(missingSelectors, [], 'JavaScript references HTML IDs that do not exist');

assert.match(html, /href=["']styles\.css(?:\?[^"']*)?["']/, 'Stylesheet link is missing');
const configIndex = html.indexOf('src="config.js"');
const cloudIndex = html.search(/src="cloud\.js(?:\?[^\"]*)?"/);
const accessoriesIndex = html.indexOf('src="accessories.js"');
const scriptIndex = html.search(/src="script\.js(?:\?[^"]*)?"/);
assert.ok(configIndex >= 0 && configIndex < cloudIndex && cloudIndex < accessoriesIndex && accessoriesIndex < scriptIndex,
  'Client scripts must load in config.js -> cloud.js -> accessories.js -> script.js order');
assert.match(html, /src="cloud\.js\?v=20261214-cloud-no-session-init-v1"/,
  'Full workspace backup must use a fresh cloud.js cache version');
assert.match(cloud, /async function exportFullWorkspaceBackup\(records, logos\)/,
  'Full workspace JSON backup must export database tables and Storage files');
assert.match(cloud, /readPaged\("spk_records", \[\["workspace_id", context\.workspaceId\]\]/,
  'Backup must query all SPK records, including soft-deleted rows');
assert.match(cloud, /rpc\("export_workspace_spk_counters"/,
  'Backup must use a workspace-scoped RPC for protected SPK counters');

assert.match(counterBackupMigration, /CREATE OR REPLACE FUNCTION public\.export_workspace_spk_counters\(p_workspace_id uuid\)/i,
  'SPK counter export must be defined in a migration');
assert.match(counterBackupMigration, /SECURITY DEFINER[\s\S]*auth\.uid\(\)[\s\S]*private\.is_workspace_member\(p_workspace_id\)/i,
  'The counter export RPC must authenticate and verify workspace membership');
assert.match(counterBackupMigration, /REVOKE ALL ON FUNCTION public\.export_workspace_spk_counters\(uuid\) FROM public, anon/i,
  'The counter export RPC must not be executable by public or anonymous users');
assert.match(counterBackupMigration, /GRANT EXECUTE ON FUNCTION public\.export_workspace_spk_counters\(uuid\) TO authenticated/i,
  'Only authenticated members may call the counter export RPC');

assert.match(cloud, /storage\.from\(BUCKET\)\.list\(folder/,
  'Backup must recursively list the workspace Storage prefix');
assert.match(cloud, /storage\.from\(BUCKET\)\.download\(file\.path\)/,
  'Backup must embed the binary Storage objects in the JSON export');
assert.match(cloud, /accessory_spk_records: accessoryRows/,
  'Backup must include accessory SPK records');
assert.match(cloud, /delivery_note_records: deliveryRows/,
  'Backup must include delivery note records');
assert.match(cloud, /design_invoice_records: invoiceRows/,
  'Backup must include design invoice records');
assert.match(cloud, /invoices: invoiceRows/,
  'Backup must expose design invoices for restore');
assert.match(cloud, /importRecords\(records, logos, invoices = \[\]\)/,
  'Cloud import must restore design invoices alongside SPK data');
assert.match(script, /exportFullWorkspaceBackup\(records, getLogos\(\)\)/,
  'Backup button must call the full-workspace export');

assert.match(cloud, /async function withWorkspaceSaveLock\(context, recordId, operation\)/,
  'SPK cloud saves must be serialized across tabs per record');
assert.match(cloud, /const lockManager = typeof navigator !== "undefined" \? navigator\.locks : null;/,
  'SPK save serialization must use the browser Web Locks API when available');
assert.match(cloud, /lockManager\.request\([\s\S]*unitee-spk-save:\$\{context\.workspaceId\}:\$\{recordId\}/,
  'SPK save serialization must use a per-record workspace lock');
assert.match(cloud, /withWorkspaceSaveLock\(\s*context,\s*recordId,\s*\(\) => context\.client\.rpc\("save_spk_guarded"/s,
  'The guarded save RPC must run inside the workspace save lock');
assert.match(cloud, /55P03\|lock timeout\|canceling statement due to lock timeout/,
  'Database lock timeouts must produce a safe, user-readable message');
assert.match(css, /@media\s+print/i, 'Print CSS is missing');
assert.ok(css.includes('.app-header, .page-nav, .cloud-panel, .editor, .preview-toolbar, .toast, .mode-notice { display: none !important; }'),
  'Print output must hide module navigation and account chrome before rendering the SPK');
assert.match(script, /async function preparePrintImages\(/, 'Print must wait for document images');
assert.match(script, /images\.map\(image => waitForImageReady\(image\)\)/, 'Print image wait callback must pass the image element');
assert.match(css, /\.spk \.size-list-group\s*\{[^}]*break-inside:\s*avoid/s, 'Print size groups should stay together');
assert.match(css, /\.spk \.approval-section\s*\{[^}]*page-break-inside:\s*avoid/s, 'Approval section should stay together in print');

assert.match(css, /#spk \.detail-size-panel \.size-list\s*\{[^}]*display:\s*grid !important;[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s,
  'Print size groups must use a compact two-column layout');

assert.match(script, /<strong class="size-qty">: \$\{item\.qty\} pcs<\/strong>/,
  'Size quantities must print inline as M : 10 pcs');
assert.match(script, /size-list-column-head/,
  'Size breakdown must use UKURAN and JUMLAH headers from the supplied print template');
assert.match(script, /<div class="size-list-total"><span>TOTAL<\/span><strong>\$\{groupTotal\} pcs<\/strong><\/div>/,
  'Each size category must print its own category total');
assert.match(css, /#spk \.design-slot\s*\{[^}]*height:\s*57mm !important/s,
  'Compact one-page A4 mode must reduce the design preview height');
assert.match(css, /#spk \.detail-size-panel \.size-list-item\s*\{[^}]*min-height:\s*3\.5mm !important/s,
  'Compact A4 size rows must use reduced vertical height');
assert.match(css, /#spk \.approval-table div\s*\{[^}]*min-height:\s*12mm !important/s,
  'Compact A4 approval signatures must use reduced height');

assert.match(css, /#spk \.detail-section\s*\{[^}]*display:\s*flex !important;[^}]*flex:\s*1 1 0 !important;/s,
  'The detail section must expand to use the remaining A4 height');
assert.match(css, /#spk \.detail-order-panel \.info\s*\{[^}]*justify-content:\s*space-evenly !important/s,
  'Order fields must be vertically distributed in the left detail panel');

assert.match(css, /#spk \.detail-section\s*\{[^}]*flex:\s*0 0 auto !important;[^}]*height:\s*auto !important;/s,
  'Detail section must use natural content height rather than filling the whole page');
assert.match(css, /#spk \.detail-order-panel \.info\s*\{[^}]*justify-content:\s*start !important;[^}]*align-content:\s*start !important;/s,
  'Order fields must stay grouped at the top of the left panel');
assert.match(css, /#spk \.detail-size-panel \.size-list\s*\{[^}]*align-content:\s*start !important;[^}]*row-gap:\s*1\.5mm !important;/s,
  'Size cards must use consistent compact gaps rather than space-between');

assert.match(css, /#spk \.design-preview\s*\{[^}]*grid-template-rows:\s*63mm auto !important/s,
  'Reference A4 preview must use the target height');
assert.match(css, /#spk \.detail-section\s*\{[^}]*flex:\s*0 0 126mm !important;[^}]*height:\s*126mm !important/s,
  'Full A4 detail panels must use the reference-proportioned height');
assert.match(css, /#spk \.detail-size-panel \.size-list\s*\{[^}]*align-content:\s*start !important;[^}]*gap:\s*2mm 2\.5mm !important/s,
  'Reference A4 size cards must use a top-aligned regular two-column grid');

assert.match(css, /@page \{ size: A4 portrait; margin: 0; \}/,
  'Full A4 mode must use the whole A4 paper');
assert.match(css, /#spk\.spk\s*\{[^}]*width:\s*196mm !important;[^}]*height:\s*283mm !important;/s,
  'SPK page must occupy the full A4 sheet inside a 7mm safe margin');
assert.match(css, /#spk\.spk\s*\{[^}]*justify-content:\s*space-between !important/s,
  'Major SPK sections must use the full A4 height without stretching content inside panels');
assert.match(css, /#spk \.approval-section\s*\{[^}]*margin:\s*4mm 0 2mm !important/s,
  'Reference A4 approval must follow the details with a consistent gap');
assert.match(script, /<strong class="size-qty">: \$\{item\.qty\} pcs<\/strong>/,
  'Size quantities must retain inline formatting');
assert.match(css, /#spk \.approval-section\s*\{[^}]*margin:\s*4mm 0 2mm !important/s,
  'Approval must follow the natural-height detail panels without an artificial gap');
assert.match(css, /#spk \.approval-section\s*\{[^}]*margin:\s*3mm 0 2mm !important/s,
  'Approval must remain near the bottom after the detail panels expand');
assert.ok(html.includes('class="detail-panel detail-order-panel"') &&
  html.includes('class="detail-panel detail-size-panel"'),
  'Detail Order and Rincian Ukuran must be rendered as two separate columns');
assert.ok(html.includes('<h3>Detail Order</h3>') && html.includes('<h3>Rincian Ukuran</h3>'),
  'Both order columns must have their own title tabs');
assert.match(css, /#spk \.detail-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, \.9fr\) minmax\(0, 1\.1fr\)/s,
  'Print order and size panels must sit side by side');
assert.match(css, /#spk \.detail-size-panel \.size-list\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s,
  'Size-category tables must also use two columns');
assert.match(css, /#spk \.size-list-total\s*\{[^}]*grid-column:\s*1 \/ -1/s,
  'The size total must span both print columns');
assert.match(css, /#spk\.spk\s*\{[^}]*height:\s*auto !important;[^}]*min-height:\s*287mm !important;/s,
  'SPK must grow beyond one page instead of clipping a large size breakdown');
assert.match(css, /#spk \.detail-layout\s*\{[^}]*break-inside:\s*auto !important;/s,
  'A long detail order block must be allowed to continue onto another page');
assert.match(css, /\.spk\s*\{[^}]*display:\s*flex/s, 'Print document should use vertical flex layout');
assert.ok(html.includes('id="designNotesCaption"') && html.includes('id="pNotes"'),
  'Notes must appear together with the uploaded design and garment guide');
assert.match(css, /\.approval-table div\s*\{[^}]*min-height:\s*12mm/s, 'Print approval rows should be compact');
assert.match(css, /\.spk \.size-list, \.spk \.size-list-heading\s*\{[^}]*font-size:\s*10pt/, 'Print size list should use larger typography');
assert.match(css, /@page \{ size: A4 portrait; margin: 7mm; \}/, 'Print page must stay A4 portrait');
assert.match(css, /\.spk \.design-preview\s*\{[^}]*flex:\s*0 0 auto; min-height:\s*0; max-height:\s*none;/s,
  'Print design preview must not force excess vertical space');
assert.match(css, /\.spk \.size-list, \.spk \.size-list-heading\s*\{[^}]*font-weight:\s*700/s, 'Print size details should be bold');
assert.match(css, /\.spk \.size-list-items\s*\{[^}]*font-weight:\s*700/s, 'Print size quantities should be bold');
assert.ok(!html.includes('designGarmentGuides') && !html.includes('garment-guide-panel'),
  'Automatic garment illustration panel must be removed from the SPK document');
assert.ok(html.includes('id="designNotesCaption"') && html.includes('id="pNotes"'),
  'SPK notes must remain below the full-width design image');
assert.ok(!script.includes('function garmentIllustrationSvg(') && !script.includes('function renderGarmentGuides()') && !script.includes('renderGarmentGuides();'),
  'Automatic sleeve illustration generation must be removed from SPK script');
assert.ok(script.includes('function renderDesignNotes()'), 'SPK design notes must update with the note input');
assert.match(css, /\.design-preview\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s,
  'Design preview must use full available width');
assert.match(css, /@media print\s*\{[\s\S]*?\.design-preview\s*\{\s*display: grid !important; grid-template-columns: minmax\(0, 1fr\) !important;/,
  'Printed SPK design image must expand across the full page width');
assert.match(css, /grid-template-rows:\s*56mm auto !important;/,
  'Printed SPK design image must use a balanced medium-height preview');
assert.match(css, /min-height:\s*56mm; height:\s*56mm;/,
  'Printed SPK design image frame must not dominate the A4 page');
assert.match(css, /\.design-notes-caption:not\(\[hidden\]\)\s*\{\s*display: block !important; grid-column:\s*1 !important;/,
  'Production notes must print directly below the full-width design image');
assert.doesNotMatch(css, /garment-guide-(?:panel|title|grid|card|view)/,
  'Garment guide styling must be fully removed');
assert.match(css, /\.design-notes-caption\[hidden\]\s*\{\s*display:\s*none/s, 'Empty notes captions must not take space');
assert.match(css, /@media print\s*\{[\s\S]*?\.design-section > \.section-title\s*\{\s*display:\s*none !important;/,
  'The design section heading must be omitted from the printed page');
assert.match(css, /\.spk > \.approval-section\s*\{\s*margin-top:\s*auto !important;/,
  'The approval area must be pushed to the bottom of the printed A4 page');
assert.match(css, /\.detail-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, \.95fr\) minmax\(0, 1\.12fr\)/s,
  'Print detail order must place order details beside the size breakdown');
assert.match(css, /\.design-section \+ \.document-section > \.section-title\s*\{[^}]*background:\s*#111/s,
  'Print detail order must use the reference dark title strip');
assert.match(css, /\.info > div\s*\{[^}]*grid-template-columns:\s*24mm minmax\(0, 1fr\)/s,
  'Print order fields must use label and value rows');
assert.match(css, /\.spk \.size-list-group\s*\{[^}]*border:\s*0; border-radius:\s*0; background:\s*transparent/s,
  'Print sleeve quantity groups must stay compact without card boxes');

assert.match(css, /\.size-list\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s, 'Print sleeve groups should be arranged in two columns');
assert.match(script, /PANJANG/, 'Long-sleeve size groups must use the PANJANG label');
assert.match(script, /LENGAN PENDEK/, 'Short-sleeve size groups must use the compact short-sleeve label');
assert.match(css, /\.spk \.size-list-group--long \.size-list-heading,[\s\S]*?\.spk \.size-list-group--long \.size-list-item \{ color: #ef2929; \}/,
  'Long-sleeve headings and quantities must be red in print');
assert.match(css, /\.spk \.size-list-items\s*\{[^}]*justify-content:\s*flex-start/s, 'Print size values should start at a consistent left edge');

for (const rpc of ['next_spk_number', 'save_spk', 'delete_spk', 'remove_workspace_member', 'create_workspace', 'add_workspace_member']) {
  assert.ok(cloud.includes(rpc), 'Supabase RPC reference is missing: ' + rpc);
}
for (const table of ['company_logos', 'spk_records', 'spk_sizes', 'spk_approvals', 'spk_design_files', 'workspace_members']) {
  assert.ok(cloud.includes(table), 'Supabase table reference is missing: ' + table);
}
assert.match(cloud, /spk-files/, 'Expected private Supabase Storage bucket reference is missing');
assert.match(html, /id="refreshWorkspaceBtn"/, 'Workspace membership refresh control is missing');
assert.match(html, /id="accountMenuBtn"/, 'Compact workspace menu control is missing');
assert.match(cloud, /ACTIVE_WORKSPACE_KEY/, 'Selected workspace must be remembered per account');
assert.match(cloud, /classList\.toggle\("hidden", cloudActive && !accountPanelOpen\)/,
  'The account panel should collapse after a workspace is active');
assert.match(cloud, /accountMenu\.textContent = cloudActive \? "Akun \/ Login" : "Login"/,
  'The compact menu must make account and login controls visible after sign-in');
assert.match(css, /body\.cloud-active \.mode-notice\s*\{\s*display:none !important;/,
  'The cloud status banner must not take space above the active SPK view');
assert.match(cloud, /event === "TOKEN_REFRESHED"[\s\S]*?return;/, 'Token refresh must not reload memberships or reset the editor');
assert.match(cloud, /CACHE_SOURCE_KEY/, 'Local records and the cloud cache must not be mixed between accounts');
assert.match(cloud, /assertWorkspaceContext\(context\)/, 'Cloud writes must reject account or workspace switches in flight');
assert.match(cloud, /workspaceLoadGeneration === loadGeneration/, 'Stale workspace loads must not replace the active cache');
assert.match(script, /window\.indexedDB\.open/, 'Form drafts need durable browser recovery storage');
assert.match(script, /window\.addEventListener\("pagehide"/, 'Draft recovery must flush when the page closes');
assert.match(script, /persistedFormRevision/, 'Concurrent autosaves must not replay an unchanged form or lose newer edits');
assert.match(script, /Number\(currentRecordVersion \|\| saved\[index\]\.version \|\| 0\)/,
  'A refreshed cloud cache must not replace the version captured by an already-open form');
assert.match(script, /window\.SpkCloud\.saveRecord\(data, \{ workspaceId: snapshot\.workspaceId, userId: snapshot\.userId \}\)/,
  'Cloud saves must be bound to the workspace and account that started the save');
assert.match(migration, /create policy "workspace members can read SPK records"[\s\S]*?private\.is_workspace_member\(workspace_id\)/,
  'SPK record reads must remain restricted to active workspace membership');
assert.match(migration, /values \('spk-files', 'spk-files', false, 15728640\)/,
  'SPK Storage must remain private with its configured size limit');

assert.match(accessories, /const TABLE = "accessory_spk_records"/);
assert.match(accessories, /getWorkspaceId\?\./, 'Accessory records must use the active shared workspace');
assert.match(accessories, /\.eq\("workspace_id", context\.workspaceId\)/, 'Accessory reads must be scoped to the active workspace');
assert.match(accessories, /\.eq\("version", state\.version\)/, 'Accessory updates must detect concurrent edits');
assert.match(accessories, /\.is\("deleted_at", null\)/, 'Archived accessory SPKs must not appear in the active list');
assert.match(accessories, /accessories\//, 'Accessory reference files must use a dedicated private Storage path');
assert.match(accessoryMigration, /alter table public\.accessory_spk_records enable row level security/);
assert.match(accessoryMigration, /private\.is_workspace_member\(workspace_id\)/);
assert.match(accessoryMigration, /revoke all on table public\.accessory_spk_records from public, anon/);
assert.match(build, /'accessories\.js'/, 'GitHub Pages build must include the accessory module');
for (const source of [html, script, cloud, accessories, delivery, invoice, config, build]) {
  assert.doesNotMatch(source, /service_role\s*[:=]\s*['"]|sb_secret_[A-Za-z0-9_-]+/i,
    'A server-only Supabase credential must never appear in client code');
}
assert.match(config, /window\.SPK_CONFIG/, 'Local config fallback is missing');
assert.match(build, /SUPABASE_URL/, 'Build must read SUPABASE_URL');
assert.match(build, /SUPABASE_ANON_KEY/, 'Build must read SUPABASE_ANON_KEY');
assert.equal(pkg.scripts?.build, 'node build-config.cjs', 'Unexpected build command');

const deliveryStyleMarker = css.indexOf('/* Surat Jalan module:');
assert.ok(deliveryStyleMarker > 0, 'Delivery module CSS marker is missing');
const accessoryPrintStart = css.lastIndexOf('@media print {', deliveryStyleMarker);
const accessoryPrintEnd = css.indexOf('\n@media (max-width: 980px)', accessoryPrintStart);
const accessoryPrintCss = css.slice(accessoryPrintStart, accessoryPrintEnd < 0 ? undefined : accessoryPrintEnd);
const printRuleBody = (source, selector) => {
  const selectorIndex = source.indexOf(selector);
  assert.ok(selectorIndex >= 0, 'Missing print selector: ' + selector);
  const openingBrace = source.indexOf('{', selectorIndex);
  const closingBrace = source.indexOf('}', openingBrace);
  assert.ok(openingBrace >= 0 && closingBrace > openingBrace, 'Malformed print rule: ' + selector);
  return source.slice(openingBrace + 1, closingBrace);
};

assert.match(accessoryPrintCss, /@page accessory-a4 \{ size: A4 portrait; margin: 10mm; \}/,
  'Accessory print must use its own A4 portrait page with standard 10mm margins');
assert.doesNotMatch(accessoryPrintCss, /@page\s*\{/,
  'Accessory print page settings must not override the original SPK page');
const accessoryDocumentRule = printRuleBody(accessoryPrintCss, 'body.accessory-mode #accessoryPrintDocument');
assert.match(accessoryDocumentRule, /page:\s*accessory-a4;/, 'Accessory document must use the named A4 page');
assert.match(accessoryDocumentRule, /width:\s*100%;/, 'Accessory document must fill only its available page width');
assert.match(accessoryDocumentRule, /max-width:\s*190mm;/, 'Accessory document must fit the A4 content box');
assert.match(accessoryDocumentRule, /box-sizing:\s*border-box;/, 'Accessory width must include its box sizing');
assert.match(accessoryDocumentRule, /overflow-wrap:\s*anywhere;/, 'Long accessory text must wrap');
assert.match(accessoryPrintCss, /body\.accessory-mode \.app\s*,[\s\S]*?body\.accessory-mode \.accessory-page-head/,
  'Printing accessories must hide the original jersey and batik SPK page');
assert.match(accessoryPrintCss, /body\.accessory-mode \.accessory-preview-card\s*\{[^}]*padding:\s*0 !important;[^}]*border:\s*0 !important;[^}]*box-shadow:\s*none !important;/s,
  'Accessory print cards must not add screen padding, borders, or shadows');
const accessoryTableRule = printRuleBody(accessoryPrintCss, 'body.accessory-mode .accessory-print-table {');
assert.match(accessoryTableRule, /width:\s*100%;/, 'Accessory table must use the content width');
assert.match(accessoryTableRule, /max-width:\s*100%;/, 'Accessory table must not overflow horizontally');
assert.match(accessoryTableRule, /table-layout:\s*fixed;/, 'Accessory table must use fixed layout');
assert.match(html, /<colgroup>\s*<col style="width: 7%">\s*<col style="width: 28%">\s*<col style="width: 49%">\s*<col style="width: 16%">\s*<\/colgroup>/,
  'Accessory table must define column widths that fit the page');
assert.match(accessoryPrintCss, /body\.accessory-mode \.accessory-print-table thead\s*\{\s*display:\s*table-header-group;\s*\}/,
  'Accessory table headers must repeat across printed pages');
assert.match(accessoryPrintCss, /body\.accessory-mode \.accessory-print-table tbody tr\s*\{[^}]*break-inside:\s*avoid;[^}]*page-break-inside:\s*avoid;/s,
  'Accessory table rows should stay together when they fit on a page');
const accessoryTableCellRule = printRuleBody(accessoryPrintCss, 'body.accessory-mode .accessory-print-table th,');
assert.match(accessoryTableCellRule, /white-space:\s*normal;/, 'Accessory table cells must allow line wrapping');
assert.match(accessoryTableCellRule, /overflow-wrap:\s*anywhere;/, 'Long text inside accessory table cells must wrap');
assert.match(accessoryPrintCss, /body\.accessory-mode \.accessory-document-section\s*\{[^}]*break-inside:\s*auto;[^}]*page-break-inside:\s*auto;/s,
  'Long accessory sections and item tables must be allowed to paginate');
assert.match(accessoryPrintCss, /body\.accessory-mode \.accessory-reference-frame img\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*100%;[^}]*max-height:\s*60mm;[^}]*object-fit:\s*contain;/s,
  'Accessory reference images must fit the page without cropping');
assert.match(accessoryPrintCss, /body\.accessory-mode \.accessory-document-approval\s*\{[^}]*break-inside:\s*avoid;[^}]*page-break-inside:\s*avoid;/s,
  'Accessory approval signatures should stay together');
assert.match(html, /<img src="assets\/unitee-logo\.png" alt="Logo UNITEE">/,
  'Accessory document must use the supplied UNITEE logo');
assert.match(css, /\.accessory-document-brand img\s*\{[^}]*max-width:\s*100%;[^}]*max-height:\s*15mm;[^}]*object-fit:\s*contain;/s,
  'UNITEE logo must fit the accessory document without distortion');
assert.match(accessoryPrintCss, /body\.accessory-mode \.accessory-document-brand img\s*\{[^}]*max-width:\s*100%;[^}]*max-height:\s*15mm;/s,
  'UNITEE logo must stay within the accessory print width');
assert.match(accessoryPrintCss, /body\.accessory-mode \.accessory-signatures > div\s*\{[^}]*min-height:\s*24mm;/s,
  'Accessory signature blocks must remain compact');
assert.doesNotMatch(accessoryPrintCss, /height:\s*297mm|transform:\s*scale/i,
  'Accessory print must paginate vertically without fixed-height scaling');
assert.ok(html.indexOf('src="accessories.js"') < html.search(/src="script\.js(?:\?[^"]*)?"/),
  'Accessory script must load before the original SPK script');
assert.ok(pkg.scripts?.check?.includes('node --check accessories.js'),
  'The accessory module must be syntax-checked');
assert.ok(pkg.scripts?.check?.includes('node --check delivery.js'),
  'The Surat Jalan module must be syntax-checked');
assert.ok(build.includes("'delivery.js'"), 'GitHub Pages build must include the Surat Jalan module');
assert.match(delivery, /const TABLE = "delivery_note_records"/);
assert.match(delivery, /\.eq\("workspace_id", context\.workspaceId\)/, 'Delivery note reads must be scoped to the active workspace');
assert.match(delivery, /\.eq\("version", previousVersion\)/, 'Delivery note updates must detect concurrent edits');
assert.match(delivery, /deleted_at/, 'Delivery note archives must use soft-delete');
assert.match(delivery, /window\.print\(\)/, 'Draft delivery notes must remain printable without saving');
assert.match(deliveryMigration, /alter table public\.delivery_note_records enable row level security/);
assert.match(deliveryMigration, /private\.is_workspace_member\(workspace_id\)/);
assert.match(deliveryMigration, /revoke all on table public\.delivery_note_records from public, anon/);
assert.match(delivery, /const LOGO_STORAGE_KEY = "spk_generator_logos_v1"/,
  'Delivery note must reuse the same SPK logo storage');
assert.ok(delivery.includes('const BRAND_BY_SLOT = { 1: "UNITEE", 2: "VENTURO", 3: "RYTMO", 4: "FORME" };'),
  'Delivery note logo choices must include the four SPK brands in slot order');
assert.ok(delivery.includes('logo_id: selectedSpkLogo()?.id'),
  'Delivery note must persist the selected SPK logo identity');
const deliveryLogoPickerPosition = html.indexOf('id="delLogoKey"');
const deliveryPreviewCardPosition = html.indexOf('class="delivery-preview-card"');
const deliveryEditorEndPosition = html.indexOf('<aside class="delivery-side">', html.indexOf('id="deliveryPage"'));
assert.ok(deliveryLogoPickerPosition > deliveryPreviewCardPosition && deliveryLogoPickerPosition > deliveryEditorEndPosition,
  'Delivery logo selection must sit in the Surat Jalan preview toolbar, not the editor');
assert.ok(html.includes('class="delivery-logo-picker"') && html.includes('<option value="">Pilih logo</option>'),
  'Delivery logo selection must use the native picker placeholder');
assert.ok(css.includes('.delivery-logo-picker select {'),
  'Delivery preview must style the native logo selector');
assert.ok(html.includes('<img id="delPreviewLogo" alt="Logo usaha" hidden>'),
  'Selected business logo must render in the document header');
assert.ok(css.includes('.delivery-sheet {') && css.includes('display: flex; flex-direction: column;'),
  'The Surat Jalan preview must reserve vertical space for the signature block');
assert.ok(css.includes('.delivery-signatures {') && css.includes('margin-top: auto') && css.includes('justify-content: center'),
  'The signature blocks must sit centered at the bottom of the document');
assert.ok(css.includes('body.delivery-mode .delivery-signatures {') && css.includes('margin-top: auto; justify-content: center;'),
  'Printed Surat Jalan signatures must remain centered at the page bottom');
assert.ok(html.includes('<span class="delivery-signature-line" aria-hidden="true"></span>'),
  'Signature ink lines must stay blank for handwritten signatures');
assert.ok(html.includes('<small id="delPreviewReceivedBy">( nama jelas )</small>') && html.includes('<small id="delPreviewSenderName">( nama jelas )</small>'),
  'Entered recipient and sender names must print below the signature lines');
assert.ok(delivery.includes('text("#delPreviewReceivedBy", value("#delReceivedBy") || "( nama jelas )")') &&
  delivery.includes('text("#delPreviewSenderName", value("#delSenderName") || "( nama jelas )")'),
  'Entered signature names must replace the explanatory name labels');
assert.match(deliveryLogoMigration, /add column if not exists logo_id text/);
assert.match(deliveryLogoMigration, /add column if not exists logo_label text/);
assert.ok(css.includes('@page delivery-a4 { size: A4 portrait; margin: 0; }'),
  'Delivery note print must use A4 portrait page settings');
const deliveryPrintRule = printRuleBody(css, 'body.delivery-mode #deliveryPrintDocument');
assert.ok(deliveryPrintRule.includes('page: delivery-a4;'),
  'Delivery note preview must use its named A4 print page');
assert.ok(build.includes("'accessories.js'"), 'GitHub Pages build must include the accessory module');

console.log('Static checks passed: UI selectors, A4 accessory pagination, workspace isolation, autosave recovery, and private Supabase access.');

const templatePrintMarker = css.lastIndexOf('Print/PDF layout follows the uploaded "Template Surat Perintah Kerja.html"');
assert.ok(templatePrintMarker >= 0, 'Template-based print styling is missing');
const templatePrintCss = css.slice(templatePrintMarker);
assert.match(templatePrintCss, /@page \{ size: A4 portrait; margin: 0; \}/,
  'Template print must use A4 with zero browser page margin');
assert.match(templatePrintCss, /#spk\.spk\s*\{[^}]*width:\s*210mm !important;[^}]*min-height:\s*297mm !important;[^}]*padding:\s*7mm !important;/s,
  'Template print must use a 210×297mm page with 7mm internal padding');
assert.match(css, /#spk \.design-slot\s*\{[^}]*height:\s*370px !important;[^}]*min-height:\s*370px !important;[^}]*max-height:\s*370px !important;/s,
  'SPK print design preview must be enlarged to fill the A4 sheet');
assert.match(templatePrintCss, /#spk \.detail-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0, 5fr\) minmax\(0, 6fr\) !important/s,
  'Template print order and size panels must use a 5:6 column ratio');
assert.match(templatePrintCss, /#spk \.detail-size-panel \.size-list\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s,
  'Template print size cards must be arranged in two columns');
assert.match(templatePrintCss, /#spk \.approval-table\s*\{[^}]*grid-template-columns:\s*repeat\(5, minmax\(0, 1fr\)\)/s,
  'Template print approval must use five equal columns');

const approvalFitCss = css.slice(css.lastIndexOf('Keep the enlarged 370px preview while fitting the approval block'));
assert.match(css, /#spk \.design-slot\s*\{[^}]*height:\s*370px !important/s,
  'The enlarged design preview must be preserved for the single-page A4 adjustment');
assert.match(approvalFitCss, /#spk \.detail-order-panel \.info > div\s*\{[^}]*min-height:\s*26px !important;[^}]*margin:\s*4px 0 !important/s,
  'Order rows must be compacted to make room for the approval block');
assert.match(approvalFitCss, /#spk \.approval-table div\s*\{[^}]*min-height:\s*34px !important/s,
  'Approval signature area must be compact enough for one A4 page');
assert.match(approvalFitCss, /#spk \.approval-section\s*\{[^}]*break-inside:\s*avoid !important/s,
  'Approval table must stay together when it fits on the page');

assert.match(approvalFitCss, /#spk \.document-section,\s*#spk \.detail-section,\s*#spk \.approval-section\s*\{[^}]*margin-top:\s*8px !important/s,
  'SPK print sections must use compact spacing to keep approval on the first A4 page');

const approvalBottomRule = css.slice(css.lastIndexOf('Keep Approval anchored to the lower edge'));
assert.match(approvalBottomRule, /#spk \.approval-section\s*\{[^}]*margin:\s*auto 0 0 !important/s,
  'Approval must sit against the bottom of the A4 SPK page');

const notesAutoHeightCss = css.slice(css.lastIndexOf('Prevent production notes from being clipped in A4 print'));
assert.match(notesAutoHeightCss, /#spk \.design-notes-caption:not\(\[hidden\]\)\s*\{[^}]*height:\s*auto !important;[^}]*min-height:\s*48px !important;[^}]*max-height:\s*none !important;[^}]*overflow:\s*visible !important/s,
  'Printed SPK notes caption must grow with multiline content instead of clipping it');
assert.match(notesAutoHeightCss, /#spk \.design-notes-caption > strong\s*\{[^}]*height:\s*auto !important;[^}]*min-height:\s*48px !important;[^}]*white-space:\s*normal !important/s,
  'Printed notes label must be allowed to wrap across multiple lines');
assert.match(notesAutoHeightCss, /#spk \.design-notes-caption \.notes-content\s*\{[^}]*height:\s*auto !important;[^}]*min-height:\s*48px !important;[^}]*overflow-wrap:\s*anywhere !important/s,
  'Printed note text must wrap and expand the caption height');
