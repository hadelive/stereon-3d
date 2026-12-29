import { expect, test, type Page } from '@playwright/test';

function trackRuntimeErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

test.describe('Stereon 3D v1.0 Production E2E Suite', () => {
  test('SN2 direct 3D drag, Undo, blocked t-Bu steric recoil, Presenter compare, and Newman side-view fallback', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
    await page.goto('/?mode=reactions&lang=vi');

    await expect(page.locator('.ruler-coord-val')).toHaveText('0%');
    const ring = page.locator('.sn2-drag-ring');
    await expect(ring).toHaveCSS('opacity', '1');
    await expect(page.locator('.stage-cue-pill')).toContainText('Kéo HO⁻ về phía C*');

    const box = await ring.boundingBox();
    expect(box).not.toBeNull();
    const startX = box!.x + box!.width / 2;
    const startY = box!.y + box!.height / 2;

    // Real mouse drag drives Walden inversion
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 120, startY, { steps: 10 });
    await page.mouse.up();

    const afterDragPct = parseInt((await page.locator('.ruler-coord-val').textContent()) ?? '0', 10);
    expect(afterDragPct).toBeGreaterThan(45);

    // Undo restores pre-drag coordinate
    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    await expect(page.locator('.ruler-coord-val')).toHaveText('0%');

    // Switch to blocked t-Bu: honest neutral visuals AND no premature ↛ spoiler before first attempt
    await page.getByRole('button', { name: 't-Bu', exact: true }).click();
    await expect(page.locator('.ruler-coord-val')).toHaveText('0%');
    await expect(page.locator('.float-equation')).toContainText('→ ?');
    await expect(page.locator('.float-equation')).not.toContainText('↛');
    await expect(page.locator('.bond-key')).toHaveCount(0);
    await expect(page.locator('.dim-group--forming')).toHaveCount(0);
    await expect(page.locator('.dim-group--breaking')).toHaveCount(0);

    // Drag t-Bu nucleophile to steric clash and verify automatic recoil to 100% + outcome reveal
    const tbuBox = await ring.boundingBox();
    expect(tbuBox).not.toBeNull();
    const tx = tbuBox!.x + tbuBox!.width / 2;
    const ty = tbuBox!.y + tbuBox!.height / 2;
    await page.mouse.move(tx, ty);
    await page.mouse.down();
    await page.mouse.move(tx + 140, ty, { steps: 10 });
    await page.mouse.up();

    await expect(page.locator('.stage-cue-pill--blocked')).toContainText('Bị cản trở lập thể');
    await expect(page.locator('.float-equation')).toContainText('↛');
    await expect(page.locator('.ruler-coord-val')).toHaveText('100%');

    // Presenter Mode substrate switcher + context-matched Class Question with manual answer reveal
    await page.getByRole('button', { name: 'Bảng giảng' }).click();
    await expect(page.locator('.app-shell.is-present-shell')).toHaveCount(1);
    await page.getByRole('button', { name: 'Câu hỏi lớp' }).click();
    await expect(page.locator('.presenter-quiz-card')).toContainText('tert-butyl bromide');
    await expect(page.locator('.presenter-quiz-card .self-check-rationale')).toHaveCount(0);
    await page.getByRole('button', { name: 'Hiện đáp án' }).click();
    await expect(page.locator('.presenter-quiz-card .self-check-rationale')).toContainText('σ*(C–Br)');
    await page.getByRole('button', { name: 'Đóng câu hỏi' }).click();

    await page.locator('.presenter-sub-switch').getByRole('button', { name: '2-Bu' }).click();
    await expect(page.locator('.float-equation')).toContainText('→');
    await page.getByRole('button', { name: 'Thoát bảng giảng' }).click();

    // Newman view triggers Side view cue and recovers
    await page.getByRole('button', { name: 'Chiếu Newman' }).click();
    const sideBtn = page.getByRole('button', { name: 'Góc nhìn bên' });
    await expect(sideBtn).toBeVisible();
    await sideBtn.click();
    await expect(ring).toHaveCSS('opacity', '1');

    expect(errors).toEqual([]);
  });

  test('Teacher lesson link round-trip, E2 English parity, and Presenter 180.0° dihedral', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
    await page.goto(
      '/?mode=reactions&rxn=sn2-walden&sub=secbutyl&lg=Br&nu=OH&t=0.500&cam=orbital&vdw=0&labels=1&rulers=1&orbitals=1&lang=vi&view=present'
    );
    await expect(page.locator('.app-shell.is-present-shell')).toHaveCount(1);
    await expect(page.locator('.ruler-coord-val')).toHaveText('50%');

    // E2 English mode: Presenter dihedral pill + zero Vietnamese characters in GeometryPanel
    await page.goto('/?mode=reactions&rxn=e2-antiperiplanar&lang=en&view=present');
    await expect(page.locator('.stage-cue-pill')).toContainText('180.0°');
    await page.getByRole('button', { name: 'Exit Classroom' }).click();
    await page.locator('.details-summary').first().click();
    const railText = (await page.locator('.monograph-rail').textContent()) ?? '';
    expect(/[ăâđêôơưàáạảãèéẹẻẽìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i.test(railText)).toBe(false);

    expect(errors).toEqual([]);
  });

  test('Diamond → Adamantane C10H16 cage toggle locks conflicting controls and updates URL', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
    await page.goto('/?mode=crystals&crystal=diamond&lang=vi');

    const cageBtn = page.getByRole('button', { name: 'Khung adamantan' });
    await expect(cageBtn).toBeVisible();
    await cageBtn.click();

    await expect(page.locator('.cage-callout')).toContainText('C₁₀H₁₆');
    await expect(page.locator('.cage-callout')).toContainText('4 CH + 6 CH₂');
    await expect(page.getByRole('button', { name: 'Mở rộng 2×2×2' })).toBeDisabled();
    await expect(page.locator('.crystal-sliders input[type="range"]').first()).toBeDisabled();
    await expect(page).toHaveURL(/cage=1/);

    expect(errors).toEqual([]);
  });

  test('Explorer makes 0 PubChem calls on cold mount, separates C1CCCCC1 vs c1ccccc1, and preserves ?cid= on 503 outage', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
    const pubchemRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('pubchem.ncbi.nlm.nih.gov')) {
        pubchemRequests.push(req.url());
      }
    });

    await page.goto('/?mode=explore&lang=vi');
    await page.waitForTimeout(400);
    expect(pubchemRequests.length).toBe(0);
    await expect(page.locator('.stage-category')).toHaveText('Ethanol');

    // Bundled Adamantane loads offline with 0 PubChem requests
    await page.getByRole('button', { name: 'Adamantane', exact: true }).click();
    await expect(page.locator('.float-equation')).toContainText('C₁₀H₁₆');
    expect(pubchemRequests.length).toBe(0);

    // Strict case-sensitive SMILES: C1CCCCC1 -> Cyclohexane (C6H12), c1ccccc1 -> Benzene (C6H6)
    await page.getByRole('button', { name: 'SMILES', exact: true }).click();
    const searchInput = page.getByLabel('Search chemical compound');
    await searchInput.fill('C1CCCCC1');
    await page.getByRole('button', { name: 'Tải', exact: true }).click();
    await expect(page.locator('.stage-category')).toHaveText('Cyclohexane');
    await expect(page.locator('.float-equation')).toContainText('C₆H₁₂');

    await searchInput.fill('c1ccccc1');
    await page.getByRole('button', { name: 'Tải', exact: true }).click();
    await expect(page.locator('.stage-category')).toHaveText('Benzene');
    await expect(page.locator('.float-equation')).toContainText('C₆H₆');
    expect(pubchemRequests.length).toBe(0);

    // Partial-success PubChem (CO2 SDF 200 + metadata 503): preserves ?cid=280 in lesson URL!
    const co2Sdf = `280\n  PubChem         3D\n\n  3  2  0  0  0  0  0  0  0  0999 V2000\n    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0\n    1.1600    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0\n   -1.1600    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0\n  1  2  2  0  0  0  0\n  1  3  2  0  0  0  0\nM  END\n`;
    await page.route('https://pubchem.ncbi.nlm.nih.gov/**', (route) => {
      const url = route.request().url();
      if (url.includes('/cid/280/SDF')) {
        return route.fulfill({ status: 200, body: co2Sdf });
      }
      return route.fulfill({ status: 503, body: 'Service Unavailable' });
    });
    await page.goto('/?mode=explore&cid=280&lang=en&view=present');
    await expect(page.locator('.float-equation')).toContainText('CO₂');
    await page.waitForTimeout(300);
    expect(page.url()).toContain('cid=280');
    expect(page.url()).not.toContain('mol=ethanol');

    // Full 503 outage on deep-linked ?cid=2519 in Presenter Mode: URL keeps cid=2519 and shows error
    await page.goto('/?mode=explore&cid=2519&lang=en&view=present');
    await expect(page.locator('.stage-cue-pill--blocked')).toContainText('temporarily unavailable');
    await page.waitForTimeout(300);
    expect(page.url()).toContain('cid=2519');
    expect(page.url()).not.toContain('mol=ethanol');

    // Filter out only the expected Chromium network log from our intentional mocked 503 PubChem test
    const unexpectedErrors = errors.filter((e) => !e.includes('503 (Service Unavailable)'));
    expect(unexpectedErrors).toEqual([]);
  });

  test('Warmed Service Worker runs all 4 studios completely offline after reload', async ({
    page,
    context
  }) => {
    // Seed a stale Stereon cache AND an unrelated origin cache on the origin BEFORE SW installs/activates
    await page.goto('/favicon.svg');
    await page.evaluate(async () => {
      await caches.open('stereon-3d-shell-stale');
      await caches.open('unrelated-origin-cache');
    });
    const errors = trackRuntimeErrors(page);
    await page.goto('/?mode=reactions&lang=vi');

    // Wait for SW registration, active controller, and verified current-release cache
    await page.waitForFunction(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      if (!reg.active || !navigator.serviceWorker.controller) return false;
      return (window as unknown as { __STEREON_OFFLINE_READY__?: boolean }).__STEREON_OFFLINE_READY__ === true;
    });
    const cacheInfo = await page.evaluate(async () => {
      const keys = await caches.keys();
      const ctrl = navigator.serviceWorker.controller;
      const ctrlCache = await new Promise<string | null>((resolve) => {
        if (!ctrl) return resolve(null);
        const ch = new MessageChannel();
        ch.port1.onmessage = (ev) => resolve((ev.data as { cacheName?: string })?.cacheName ?? null);
        ctrl.postMessage({ type: 'STEREON_SW_INFO' }, [ch.port2]);
      });
      return { keys, ctrlCache };
    });
    expect(cacheInfo.ctrlCache).toMatch(/^stereon-3d-shell-/);
    expect(cacheInfo.keys).toContain(cacheInfo.ctrlCache);
    expect(cacheInfo.keys).toContain('unrelated-origin-cache');
    expect(cacheInfo.keys).not.toContain('stereon-3d-shell-stale');

    // Disconnect network completely and reload
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('.wordmark-title')).toHaveText('Stereon');
      await expect(page.locator('.ruler-coord-val')).toHaveText('0%');

      // Switch across all 4 lazy-loaded studios while 100% offline!
      await page.getByRole('button', { name: 'Hình học & Vô cơ' }).click();
      await expect(page.locator('.stage-category')).toContainText('AX₃E');

      await page.getByRole('button', { name: 'Ô mạng tinh thể' }).click();
      await expect(page.locator('.stage-category')).toContainText('NaCl');

      await page.getByRole('button', { name: 'Phân tử & Lập thể' }).click();
      await expect(page.locator('.stage-category')).toHaveText('Ethanol');
      await page.getByRole('button', { name: 'Adamantane', exact: true }).click();
      await expect(page.locator('.float-equation')).toContainText('C₁₀H₁₆');
    } finally {
      await context.setOffline(false);
    }

    expect(errors).toEqual([]);
  });

  test('All 4 studios survive real WEBGL_lose_context loss and restoration while preserving lesson state', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
    await page.addInitScript(() => {
      const origGetContext = HTMLCanvasElement.prototype.getContext;
      (window as unknown as { __STEREON_GLS__?: WebGLRenderingContext[] }).__STEREON_GLS__ = [];
      HTMLCanvasElement.prototype.getContext = function (
        type: string,
        ...rest: unknown[]
      ) {
        const ctx = (origGetContext as (...a: unknown[]) => unknown).call(this, type, ...rest);
        if (ctx && (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl')) {
          (window as unknown as { __STEREON_GLS__: WebGLRenderingContext[] }).__STEREON_GLS__.push(
            ctx as WebGLRenderingContext
          );
        }
        return ctx;
      } as typeof HTMLCanvasElement.prototype.getContext;
    });

    const routes = [
      { url: '/?mode=reactions&rxn=sn2-walden&t=0.500&lang=en', checkSel: '.ruler-coord-val', expected: '50%' },
      { url: '/?mode=vsepr&s=2&d=0&e=2&lang=en', checkSel: '.stage-category', expected: 'AX₂E₂' },
      { url: '/?mode=crystals&crystal=diamond&cage=1&lang=en', checkSel: '.cage-callout', expected: 'C₁₀H₁₆' },
      { url: '/?mode=explore&mol=adamantane&lang=en', checkSel: '.stage-category', expected: 'Adamantane' }
    ];

    for (const item of routes) {
      await page.goto(item.url);
      await expect(page.locator(item.checkSel)).toContainText(item.expected);
      await expect(page.locator('.viewport-canvas-wrap canvas')).toHaveCount(1);

      const usedRealExt = await page.evaluate(() => {
        const gls = (window as unknown as { __STEREON_GLS__?: WebGLRenderingContext[] }).__STEREON_GLS__ ?? [];
        const gl = gls[gls.length - 1];
        const ext = gl?.getExtension('WEBGL_lose_context');
        if (!ext) return false;
        (window as unknown as { __ACTIVE_LOSE_EXT__?: WEBGL_lose_context }).__ACTIVE_LOSE_EXT__ = ext;
        ext.loseContext();
        return true;
      });
      expect(usedRealExt).toBe(true);
      await expect(page.locator('.webgl-recovery-banner')).toBeVisible();

      await page.evaluate(() => {
        const ext = (window as unknown as { __ACTIVE_LOSE_EXT__?: WEBGL_lose_context }).__ACTIVE_LOSE_EXT__;
        if (!ext) throw new Error('WEBGL_lose_context extension missing');
        ext.restoreContext();
      });
      await expect(page.locator('.webgl-recovery-banner')).toHaveCount(0);
      await expect(page.locator(item.checkSel)).toContainText(item.expected);
    }

    expect(errors).toEqual([]);
  });

  test('Responsive layout matrix (1280x800, 1024x768, 768x1024, 390x844) has zero horizontal overflow', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
    const viewports = [
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 }
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto('/?mode=reactions&lang=vi');
      await expect(page.locator('.wordmark-title')).toHaveText('Stereon');
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth
      }));
      expect(overflow.scrollW).toBeLessThanOrEqual(overflow.innerW);
    }

    // Projector 1024x768 Presenter Mode: masthead tabs must never overlap right-side action buttons
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto('/?mode=reactions&rxn=sn2-walden&sub=secbutyl&lang=vi&view=present');
    const mastheadBoxes = await page.evaluate(() => {
      const nav = document.querySelector('.studio-switcher')?.getBoundingClientRect();
      const actions = document.querySelector('.masthead-actions')?.getBoundingClientRect();
      return nav && actions ? { navRight: nav.right, actionsLeft: actions.left } : null;
    });
    expect(mastheadBoxes).not.toBeNull();
    expect(mastheadBoxes!.navRight).toBeLessThanOrEqual(mastheadBoxes!.actionsLeft + 1);

    expect(errors).toEqual([]);
  });

  test('v1.1 Chirality & Mirror Lab: keeps 4 top-level tabs, proves E achiral vs G chiral, meso poses, and Guided CIP', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
    await page.goto('/?mode=explore&lesson=chirality&lang=vi');

    // Strictly 4 top-level studio tabs (no nav explosion)
    await expect(page.locator('.studio-switcher .index-link')).toHaveCount(4);
    await expect(page.locator('.three-canvas-host canvas')).toHaveCount(1);

    // Default sample G (sec-butylbenzene): non-superimposable chiral
    await expect(page.locator('.monograph-rail')).toContainText('Không chồng khít');
    await expect(page.locator('.monograph-rail')).toContainText('+1.000000');

    // Guided CIP view mounts priority badges 1..4
    await page.getByRole('button', { name: 'Soi CIP (1→2→3)' }).click();
    await expect(page.locator('.cip-priority-badge')).toHaveCount(4);
    await expect(page).toHaveURL(/cip=1/);

    // Switch to Compound E (tert-butylbenzene): superimposable 0.000 Å & CIP button disabled
    await page.getByRole('button', { name: 'E: t-BuPh' }).click();
    await expect(page.locator('.monograph-rail')).toContainText('Chồng khít');
    await expect(page.locator('.monograph-rail')).toContainText('0.000 Å');
    await expect(page.getByRole('button', { name: 'Soi CIP (1→2→3)' })).toBeDisabled();

    // Switch to Meso 2,3-dichlorobutane: both anti and eclipsed superimpose at 0.000 Å
    await page.getByRole('button', { name: 'Meso (2R,3S)' }).click();
    await expect(page.locator('.monograph-rail')).toContainText('0.000 Å');
    await page.getByRole('button', { name: 'Che khuất (gương σ)' }).click();
    await expect(page).toHaveURL(/pose=eclipsed/);
    await expect(page.locator('.monograph-rail')).toContainText('0.000 Å');

    expect(errors).toEqual([]);
  });

  test('v1.2 Octahedral CFT, VSEPR Hybridization, and Crystal Enrichments (BCC, ZnS, CaF2, FCC voids)', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);

    // Octahedral CFT: HS [Fe(H2O)6]2+ (4.90 BM) -> LS [Fe(CN)6]4- (0.00 BM) -> Cu2+ Jahn-Teller
    await page.goto('/?mode=vsepr&lesson=field&lang=en');
    await expect(page.locator('.studio-switcher .index-link')).toHaveCount(4);
    await expect(page.locator('.monograph-rail')).toContainText('4.90 BM');
    await expect(page.locator('.monograph-rail')).toContainText('-0.4 Δₒ');

    await page.getByRole('button', { name: '[Fe(CN)₆]⁴⁻ (LS)' }).click();
    await expect(page.locator('.monograph-rail')).toContainText('0.00 BM');
    await expect(page.locator('.monograph-rail')).toContainText('-2.4 Δₒ');

    await page.getByRole('button', { name: 'Cu²⁺ (d⁹ Jahn–Teller)' }).click();
    await expect(page.locator('#jt-elongation-slider')).toBeVisible();
    await expect(page.locator('.monograph-rail')).toContainText('Tetragonal D₄h Splitting');
    await expect(page).toHaveURL(/complex=cu-jt/);

    // Switch back to VSEPR & enable Hybridization + pi on CO2, verify disabled on SF6
    await page.getByRole('button', { name: 'VSEPR & Hybrids' }).click();
    await page.getByRole('button', { name: 'CO₂', exact: true }).click();
    await page.getByRole('button', { name: 'Hybrids + π' }).click();
    await expect(page.locator('.monograph-rail')).toContainText('orthogonal π systems');
    await expect(page).toHaveURL(/hybrid=1/);

    await page.getByRole('button', { name: 'SF₆', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Hybrids + π' })).toBeDisabled();

    // Crystals: BCC, ZnS, CaF2, and FCC interstitial voids
    await page.goto('/?mode=crystals&crystal=caf2&lang=en');
    await expect(page.locator('.monograph-rail')).toContainText('4 CaF₂');
    await expect(page.locator('.monograph-rail')).toContainText('62.63%');
    await page.getByRole('button', { name: 'α-Fe (BCC)' }).click();
    await expect(page.locator('.monograph-rail')).toContainText('68.02%');
    await page.getByRole('button', { name: 'ZnS (Sphalerite)' }).click();
    await expect(page.locator('.monograph-rail')).toContainText('74.89%');

    await page.goto('/?mode=crystals&crystal=fcc&voids=both&lang=en');
    await expect(page.getByRole('button', { name: 'Voids: Oct + Tet' })).toBeVisible();
    await expect(page.locator('.monograph-rail')).toContainText('4 Cu');

    expect(errors).toEqual([]);
  });

  test('v1.3 Adamantane 3D Pathway (A -> B -> C -> D) and direct Diamond cage handoff + mobile check', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
    await page.goto('/?mode=reactions&lesson=pathway&step=A&lang=vi');

    await expect(page.locator('.studio-switcher .index-link')).toHaveCount(4);
    await expect(page.locator('.float-equation')).toContainText('2 C₅H₆');

    await page.getByRole('button', { name: 'Tiếp' }).click();
    await expect(page).toHaveURL(/step=B/);
    await expect(page.locator('.float-equation')).toContainText('endo-Dicyclopentadiene');

    await page.getByRole('button', { name: 'Tiếp' }).click();
    await expect(page).toHaveURL(/step=C/);
    await expect(page.locator('.float-equation')).toContainText('endo-Tetrahydrodicyclopentadiene');

    await page.getByRole('button', { name: 'Tiếp' }).click();
    await expect(page).toHaveURL(/step=D/);
    await expect(page.locator('.float-equation')).toContainText('Adamantane');

    // Direct jump from Stage D to Diamond -> Adamantane cage
    await page.getByRole('button', { name: 'Mở khung Adamantane trong mạng Kim cương' }).click();
    await expect(page).toHaveURL(/mode=crystals.*crystal=diamond.*cage=1/);
    await expect(page.locator('.cage-callout')).toContainText('C₁₀H₁₆');

    // Verify all 3 new lessons have zero horizontal overflow on 390x844 mobile viewport
    await page.setViewportSize({ width: 390, height: 844 });
    for (const url of [
      '/?mode=explore&lesson=chirality&lang=vi',
      '/?mode=vsepr&lesson=field&lang=vi',
      '/?mode=reactions&lesson=pathway&step=B&lang=vi'
    ]) {
      await page.goto(url);
      await expect(page.locator('.three-canvas-host canvas')).toHaveCount(1);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth
      }));
      expect(overflow.scrollW).toBeLessThanOrEqual(overflow.innerW);
    }

    expect(errors).toEqual([]);
  });

  test('v2.0 Complete Ideas: arbitrary chirality handoff, allene/E-Z, CFT Td/D4h, multi-center C6H6, HCP+Miller, Prelog+Custom pathway, and Self-Check', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);

    // 1. Molecule Explorer -> Inspect Chirality handoff on bundled Ethanol
    await page.goto('/?mode=explore&lang=vi');
    await page.getByRole('button', { name: 'Soi gương 3D' }).click();
    await expect(page.locator('.float-equation')).toContainText('Ethanol');
    await expect(page.locator('.monograph-rail')).toContainText('0.000 Å');

    // Return to curated: check Allene (aR/aS) chiral & Alkene (E/Z) achiral + answer Self-Check
    await page.getByRole('button', { name: 'Allene (aR/aS)' }).click();
    await expect(page.locator('.monograph-rail')).toContainText('Không chồng khít');
    await page.getByRole('button', { name: 'Alkene (E/Z)' }).click();
    await expect(page.locator('.monograph-rail')).toContainText('0.000 Å');

    await page.locator('.self-check-disclosure summary').click();
    await page.locator('.self-check-opt').first().click();
    await expect(page.locator('.self-check-rationale').first()).toContainText('Chính xác');

    // 2. CFT Tetrahedral (Td) [CoCl4]2- & Square Planar (D4h) [Ni(CN)4]2-
    await page.goto('/?mode=vsepr&lesson=field&lang=en');
    await page.getByRole('button', { name: 'Tetrahedral (T_d)' }).click();
    await expect(page.locator('.float-equation')).toContainText('[CoCl₄]²⁻');
    await expect(page.locator('.monograph-rail')).toContainText('-1.2 Δₜ');
    await expect(page.locator('.monograph-rail')).toContainText('3.87 BM');

    await page.getByRole('button', { name: 'Square Planar (D₄h)' }).click();
    await expect(page.locator('.float-equation')).toContainText('[Ni(CN)₄]²⁻');
    await expect(page.locator('.monograph-rail')).toContainText('0.00 BM');

    // 3. Multi-center hybridization: Benzene (C6H6)
    await page.goto('/?mode=vsepr&mc=benzene&lang=en');
    await expect(page.locator('.stage-category')).toHaveText('C₆H₆');
    await expect(page.locator('.monograph-rail')).toContainText('delocalized 6-electron aromatic');

    // 4. Crystals: Mg (HCP) + Miller plane (111) on FCC
    await page.goto('/?mode=crystals&crystal=hcp&lang=en');
    await expect(page.locator('.monograph-rail')).toContainText('P6₃/mmc');
    await expect(page.locator('.monograph-rail')).toContainText('74.05%');
    await page.goto('/?mode=crystals&crystal=fcc&miller=111&lang=en');
    await expect(page.getByRole('button', { name: '(111)' })).toHaveAttribute('aria-pressed', 'true');

    // 5. Pathway: Prelog-Seiwerth (2016) + Custom Scheme Builder (offline bundled cyclohexane -> benzene -> aspirin)
    await page.goto('/?mode=reactions&lesson=pathway&route=prelog&lang=en');
    await expect(page.locator('.float-equation')).toContainText('C₁₂H₁₆O₄');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('.float-equation')).toContainText('C₁₀H₁₄Br₂');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('.float-equation')).toContainText('C₁₀H₁₆');

    await page.getByRole('button', { name: 'Custom Scheme' }).click();
    await expect(page.locator('.pathway-node-btn')).toHaveCount(3);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('.float-equation')).toContainText('Benzene');
    await expect(page.locator('.monograph-rail')).toContainText('−6 H');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('.float-equation')).toContainText('Adamantane');

    // Still strictly 4 top-level studio tabs!
    await expect(page.locator('.studio-switcher .index-link')).toHaveCount(4);
    expect(errors).toEqual([]);
  });

  test('v3.0 Conformation Lab: Butane spoiler-free challenge, clockwise 3D drag + Undo, ArrowRight escape, energy right-edge, Make E2 Happen unlock, and Presenter 1024x768 non-overlap', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);

    // 1. Opening Butane lowest-energy challenge with spoiled phi=180 MUST reset to unsolved +25.0° with hidden energy curve
    await page.goto('/?mode=reactions&lesson=conformation&sample=butane&challenge=lowest&phi=180&lang=vi');
    await expect(page.locator('.studio-switcher .index-link')).toHaveCount(4);
    await expect(page.locator('.three-canvas-host canvas')).toHaveCount(1);
    await expect(page.locator('.float-equation')).toContainText('+25.0°');
    await expect(page.locator('.butane-energy-svg')).toHaveCount(0);
    await expect(page.locator('.stage-cue-pill--solved')).toHaveCount(0);

    // Real clockwise pointer drag on the 3D circular torsion knob MUST increase phi (knob moves clockwise WITH pointer!)
    const knob = page.locator('.torsion-drag-knob');
    await expect(knob).toBeVisible();
    const kBox = await knob.boundingBox();
    expect(kBox).not.toBeNull();
    const kx = kBox!.x + kBox!.width / 2;
    const ky = kBox!.y + kBox!.height / 2;
    await page.mouse.move(kx, ky);
    await page.mouse.down();
    await page.mouse.move(kx + 45, ky + 55, { steps: 8 });
    await page.mouse.up();

    const afterDragText = (await page.locator('.ruler-coord-val').textContent()) ?? '';
    const afterDragDeg = parseFloat(afterDragText);
    expect(afterDragDeg).toBeGreaterThan(35);

    // Clicking Undo genuinely restores pre-drag +25.0°!
    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    await expect(page.locator('.float-equation')).toContainText('+25.0°');

    // Rotate to 180° via accessible slider -> solves challenge, reveals qualitative energy curve with intact right endpoint
    const slider = page.locator('#torsion-angle-slider');
    await slider.fill('180');
    await expect(page.locator('.stage-cue-pill--solved')).toBeVisible();
    await expect(page.locator('.butane-energy-svg')).toBeVisible();
    const pathD = (await page.locator('.energy-curve-path').getAttribute('d')) ?? '';
    expect(pathD.endsWith('L298.0,18.0')).toBe(true); // 360° lands on right edge (padL+innerW=298), NEVER slashes back to 22.0!
    expect(page.url()).not.toContain('phi=');

    // Keyboard ArrowRight after solving MUST advance freely (not get stuck snapping back to 180!)
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const afterKeysVal = Number(await slider.inputValue());
    expect(afterKeysVal).toBeGreaterThanOrEqual(190);
    // Moving away from 180° honestly clears the live solved badge!
    await expect(page.locator('.stage-cue-pill--solved')).toHaveCount(0);

    // 2. Stage 2: Launch "Make E2 Happen" directly from existing E2 reaction (neutral spoiler-free challenge=e2)
    await page.goto('/?mode=reactions&rxn=e2-antiperiplanar&lang=vi');
    await page.getByRole('button', { name: 'Tự xoay phân tử' }).click();
    await expect(page).toHaveURL(/lesson=conformation.*sample=e2.*challenge=e2/);
    await expect(page.locator('.float-equation')).toContainText('→ ?');
    await expect(page.locator('.float-equation')).toContainText('+90.0°');
    await expect(page.locator('.newman-svg')).toBeVisible();

    // Align designated Hβ to 180° -> unlocks E2 playback, reveals (E)-but-2-ene, and replaces tetrahedral Newman SVG during playback
    await page.locator('#torsion-angle-slider').fill('180');
    await expect(page.locator('.stage-cue-pill--solved')).toContainText('180°');
    await expect(page.locator('.float-equation')).toContainText('(E)-but-2-ene');
    const e2Slider = page.locator('#e2-progress-slider');
    await expect(e2Slider).toBeVisible();
    await e2Slider.fill('0.5');
    await expect(page.locator('.newman-svg')).toHaveCount(0);

    // 3. Mobile 390x844 & Projector 1024x768 Presenter Mode: zero overflow & zero overlap between challenge bar and toolbar
    for (const vp of [
      { width: 390, height: 844 },
      { width: 1024, height: 768 }
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/?mode=reactions&lesson=conformation&sample=e2&challenge=e2&view=present&lang=vi');
      await expect(page.locator('.three-canvas-host canvas')).toHaveCount(1);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth
      }));
      expect(overflow.scrollW).toBeLessThanOrEqual(overflow.innerW);

      const boxCheck = await page.evaluate(() => {
        const bar = document.querySelector('.presenter-challenge-bar')?.getBoundingClientRect();
        const tb = document.querySelector('.stage-tools')?.getBoundingClientRect();
        if (!bar || !tb) return { overlap: false };
        const overlap =
          bar.left < tb.right && bar.right > tb.left && bar.top < tb.bottom && bar.bottom > tb.top;
        return { overlap };
      });
      expect(boxCheck.overlap).toBe(false);
    }

    expect(errors).toEqual([]);
  });

  test('v3.1 Cyclohexane Chair Flip: spoiler-free Challenge 4, vertical C1 3D drag + Undo, ax/eq exchange, 1,3-diaxial clash relief, and cis-1,2 parity', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);

    // 1. Challenge 4 with spoiled s=1 MUST reset to unsolved 0% diaxial trans-1,2 with hidden energy curve & NO Play bypass
    await page.goto('/?mode=reactions&lesson=conformation&sample=cyclohexane&challenge=chair&s=1&lang=vi');
    await expect(page.locator('.studio-switcher .index-link')).toHaveCount(4);
    await expect(page.locator('.three-canvas-host canvas')).toHaveCount(1);
    await expect(page.locator('.ruler-coord-val')).toHaveText('0%');
    await expect(page.locator('.butane-energy-svg')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Lật ghế tự động' })).toHaveCount(0);
    await expect(page.locator('.chair-sub-tag--axial')).toHaveCount(2);
    await expect(page.locator('.chair-clash-badge')).toContainText('Va chạm 1,3-diaxial');

    // Direct drag on C1 handle flips ring smoothly & enables Undo
    const handle = page.locator('.chair-flip-knob');
    await expect(handle).toBeVisible();
    const hBox = await handle.boundingBox();
    expect(hBox).not.toBeNull();
    const hx = hBox!.x + hBox!.width / 2;
    const hy = hBox!.y + hBox!.height / 2;
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.mouse.move(hx, hy + 65, { steps: 8 });
    await page.mouse.up();

    const pctAfterDrag = parseInt((await page.locator('.ruler-coord-val').textContent()) ?? '0', 10);
    expect(pctAfterDrag).toBeGreaterThan(25);
    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    await expect(page.locator('.ruler-coord-val')).toHaveText('0%');

    // Flip to 100% Chair 2 -> solves challenge, converts both methyls to equatorial, relieves clash, reveals energy curve & Play
    await page.locator('#chair-flip-slider').fill('1');
    await expect(page.locator('.stage-cue-pill--solved')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lật ghế tự động' })).toBeVisible();
    await expect(page.locator('.chair-sub-tag--equatorial')).toHaveCount(2);
    await expect(page.locator('.chair-clash-badge.is-clear')).toContainText('Không cản trở 1,3-diaxial');
    await expect(page.locator('.butane-energy-svg')).toBeVisible();
    expect(page.url()).not.toContain('&s=');

    // 2. Free Chair Flip -> cis-1,2-dimethylcyclohexane preserves (ax, eq) <-> (eq, ax)
    await page.getByRole('button', { name: 'Lật ghế Cyclohexane' }).click();
    await page.getByRole('button', { name: 'cis-1,2', exact: true }).click();
    await expect(page.locator('.chair-sub-tag--axial')).toHaveCount(1);
    await expect(page.locator('.chair-sub-tag--equatorial')).toHaveCount(1);
    await page.locator('#chair-flip-slider').fill('1');
    await expect(page.locator('.chair-sub-tag--axial')).toHaveCount(1);
    await expect(page.locator('.chair-sub-tag--equatorial')).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test('v3.2 Instrument Refinement: 3-mode nav + mechanism picker, recipe-aware drag cue, persistent CFT phase key, and 0 idle WebGL renders', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);

    // 1. Default SN2: 3-mode nav + compact mechanism picker + recipe-aware drag cue + docked stage-tools + 3 Focus labels
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?mode=reactions&lang=vi');
    await expect(page.locator('.float-index .float-tab')).toHaveCount(3);
    await expect(page.locator('.rxn-picker-btn')).toContainText('01');
    await expect(page.locator('.stage-cue-pill')).toContainText('Kéo HO⁻ về phía C*');
    await expect(page.locator('.stage-tools')).toBeVisible();

    // Verify SN2 rail fits above the fold on 1440x900 (both bottom disclosures visible without scrolling!)
    const selfCheckRect = await page.locator('.self-check-disclosure summary').boundingBox();
    expect(selfCheckRect).not.toBeNull();
    expect(selfCheckRect!.y + selfCheckRect!.height).toBeLessThanOrEqual(900);

    // Verify Focus labels default to 3 visible reacting tags (O, C*, Br), cycling Focus -> All -> Off -> Focus
    await page.waitForTimeout(200);
    const focusVisibleCount = await page.evaluate(() => {
      const tags = Array.from(document.querySelectorAll<HTMLElement>('.atom-tag'));
      return tags.filter((el) => getComputedStyle(el).opacity === '1').length;
    });
    expect(focusVisibleCount).toBe(3);

    await page.getByRole('button', { name: 'Nhãn: Trọng tâm' }).click();
    await expect(page.getByRole('button', { name: 'Nhãn: Tất cả' })).toBeVisible();
    await page.waitForTimeout(150);
    const allVisibleCount = await page.evaluate(() => {
      const tags = Array.from(document.querySelectorAll<HTMLElement>('.atom-tag'));
      return tags.filter((el) => getComputedStyle(el).opacity === '1').length;
    });
    expect(allVisibleCount).toBeGreaterThan(3);

    await page.getByRole('button', { name: 'Nhãn: Tất cả' }).click();
    await expect(page.getByRole('button', { name: 'Nhãn: Tắt' })).toBeVisible();
    await page.getByRole('button', { name: 'Nhãn: Tắt' }).click();
    await expect(page.getByRole('button', { name: 'Nhãn: Trọng tâm' })).toBeVisible();

    // Open folded SN2 reactant disclosure and switch Nu- to CN- -> drag cue updates live
    await page.locator('.sn2-composer-disclosure summary').click();
    await page.getByRole('button', { name: 'CN⁻', exact: true }).click();
    await expect(page.locator('.stage-cue-pill')).toContainText('Kéo CN⁻ về phía C*');

    // Verify 0 idle WebGL renders over 2s after settling on SN2 AND positive redraw on interaction!
    await page.waitForTimeout(1000);
    const sn2CountBefore = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    expect(sn2CountBefore).toBeGreaterThan(0);
    await page.waitForTimeout(2000);
    const sn2CountAfter = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    expect(sn2CountAfter - sn2CountBefore).toBe(0);

    // Positive redraw check: toggling VdW shell after idle MUST trigger a fresh WebGL render
    await page.getByRole('button', { name: 'Vỏ vdW' }).click();
    await page.waitForTimeout(150);
    const sn2AfterToggle = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    expect(sn2AfterToggle).toBeGreaterThan(sn2CountAfter);

    // Open mechanism picker dropdown and switch lazily to E2, then back to cached SN2 without getting stuck
    await page.locator('.rxn-picker-btn').click();
    await expect(page.locator('.rxn-picker-menu')).toBeVisible();
    await page.locator('.rxn-picker-item', { hasText: '02' }).click();
    await expect(page).toHaveURL(/rxn=e2-antiperiplanar/);
    await expect(page.locator('.float-equation')).toContainText('but-2-ene');

    // Portrait mobile 390x844 (656px+ canvas): SN2 settles to 0 idle renders AND mechanism picker stays strictly inside viewport
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?mode=reactions&lang=vi&view=present');
    await page.waitForTimeout(1100);
    const portBefore = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    await page.waitForTimeout(1500);
    const portAfter = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    expect(portAfter - portBefore).toBe(0);

    await page.locator('.rxn-picker-btn').click();
    const menuBox = await page.locator('.rxn-picker-menu').boundingBox();
    expect(menuBox).not.toBeNull();
    expect(menuBox!.x).toBeGreaterThanOrEqual(0);
    expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(390);
    await page.locator('.rxn-picker-item', { hasText: '03' }).click();
    await expect(page).toHaveURL(/rxn=diels-alder-endo/);

    // Verify 2-row mobile reaction ruler keeps full-width track (>= 340px) even in Presenter Mode!
    const mobileTrackBox = await page.locator('.ruler-track').boundingBox();
    expect(mobileTrackBox).not.toBeNull();
    expect(mobileTrackBox!.width).toBeGreaterThanOrEqual(340);

    // VSEPR orbit + reset preserves visible angle tag (regression check for camera matrix order)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?mode=vsepr&lang=vi');
    await expect(page.locator('.angle-tag')).toHaveCSS('opacity', '1');
    const vseprCanvas = page.locator('.viewport-canvas-wrap canvas');
    const vcBox = await vseprCanvas.boundingBox();
    expect(vcBox).not.toBeNull();
    await page.mouse.move(vcBox!.x + vcBox!.width / 2, vcBox!.y + vcBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(vcBox!.x + vcBox!.width / 2 + 120, vcBox!.y + vcBox!.height / 2 + 60, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Đặt lại', exact: true }).click();
    await page.waitForTimeout(150);
    await expect(page.locator('.angle-tag')).toHaveCSS('opacity', '1');

    // Verify 0 idle WebGL renders on Conformation Lab & CrystalFieldLab + persistent CFT phase legend at 1024x768 & 390x844
    await page.goto('/?mode=reactions&lesson=conformation&sample=butane&lang=vi');
    await expect(page.locator('.three-canvas-host canvas')).toHaveCount(1);
    await page.waitForTimeout(900);
    const confBefore = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    await page.waitForTimeout(1800);
    const confAfter = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    expect(confAfter - confBefore).toBe(0);

    for (const vp of [
      { width: 1024, height: 768 },
      { width: 390, height: 844 }
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/?mode=vsepr&lesson=field&lang=vi');
      await expect(page.locator('.bond-key--phase')).toBeVisible();
      await expect(page.locator('.bond-key--phase')).toContainText('Pha hàm sóng');
    }

    await page.waitForTimeout(900);
    const cftBefore = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    await page.waitForTimeout(1800);
    const cftAfter = await page.evaluate(
      () => (window as unknown as { __STEREON_RENDER_COUNT__?: number }).__STEREON_RENDER_COUNT__ ?? 0
    );
    expect(cftAfter - cftBefore).toBe(0);

    expect(errors).toEqual([]);
  });
});
