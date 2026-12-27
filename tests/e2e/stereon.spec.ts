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
    await expect(page.locator('.stage-cue-pill')).toContainText('Kéo tác nhân về phía C');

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

    // Switch to blocked t-Bu: honest neutral visuals (zero forming/breaking legend or colored calipers)
    await page.getByRole('button', { name: 't-Bu', exact: true }).click();
    await expect(page.locator('.ruler-coord-val')).toHaveText('0%');
    await expect(page.locator('.bond-key')).toHaveCount(0);
    await expect(page.locator('.dim-group--forming')).toHaveCount(0);
    await expect(page.locator('.dim-group--breaking')).toHaveCount(0);

    // Drag t-Bu nucleophile to steric clash and verify automatic recoil to 100%
    const tbuBox = await ring.boundingBox();
    expect(tbuBox).not.toBeNull();
    const tx = tbuBox!.x + tbuBox!.width / 2;
    const ty = tbuBox!.y + tbuBox!.height / 2;
    await page.mouse.move(tx, ty);
    await page.mouse.down();
    await page.mouse.move(tx + 140, ty, { steps: 10 });
    await page.mouse.up();

    await expect(page.locator('.stage-cue-pill--blocked')).toContainText('Bị cản trở lập thể');
    await expect(page.locator('.ruler-coord-val')).toHaveText('100%');

    // Presenter Mode substrate switcher
    await page.getByRole('button', { name: 'Bảng giảng' }).click();
    await expect(page.locator('.app-shell.is-present-shell')).toHaveCount(1);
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
    await page.locator('.details-summary').click();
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

    // Mock 503 outage on deep-linked ?cid=2519 in Presenter Mode: URL keeps cid=2519 and shows error
    await page.route('https://pubchem.ncbi.nlm.nih.gov/**', (route) =>
      route.fulfill({ status: 503, body: 'Service Unavailable' })
    );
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
    const errors = trackRuntimeErrors(page);
    await page.goto('/?mode=reactions&lang=vi');

    // Wait for SW registration, active controller, and offline-manifest precache verification
    await page.waitForFunction(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      if (!reg.active || !navigator.serviceWorker.controller) return false;
      const manifestRes = await caches.match('/offline-manifest.json');
      if (!manifestRes) return false;
      const data = await manifestRes.json();
      const hits = await Promise.all(
        ['/index.html', ...data.assets].map((u: string) => caches.match(u))
      );
      return hits.every(Boolean);
    });

    // Disconnect network completely and reload
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('.wordmark-title')).toHaveText('Stereon');
      await expect(page.locator('.ruler-coord-val')).toHaveText('0%');

      // Switch across all 4 lazy-loaded studios while 100% offline!
      await page.getByRole('button', { name: 'VSEPR & Lai hoá' }).click();
      await expect(page.locator('.stage-category')).toContainText('AX₃E');

      await page.getByRole('button', { name: 'Ô mạng tinh thể' }).click();
      await expect(page.locator('.stage-category')).toContainText('NaCl');

      await page.getByRole('button', { name: 'Tra cứu chất' }).click();
      await expect(page.locator('.stage-category')).toHaveText('Ethanol');
      await page.getByRole('button', { name: 'Adamantane', exact: true }).click();
      await expect(page.locator('.float-equation')).toContainText('C₁₀H₁₆');
    } finally {
      await context.setOffline(false);
    }

    expect(errors).toEqual([]);
  });

  test('All 4 studios survive forced WebGL context loss and restoration while preserving lesson state', async ({
    page
  }) => {
    const errors = trackRuntimeErrors(page);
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

      // Dispatch webglcontextlost and verify recovery banner appears & preserves lesson state
      await page.evaluate(() => {
        const canvas = document.querySelector('.viewport-canvas-wrap canvas');
        if (!canvas) throw new Error('Canvas missing');
        canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
      });
      await expect(page.locator('.webgl-recovery-banner')).toBeVisible();

      // Dispatch webglcontextrestored and verify studio resumes with exact lesson intact
      await page.evaluate(() => {
        const canvas = document.querySelector('.viewport-canvas-wrap canvas');
        if (!canvas) throw new Error('Canvas missing');
        canvas.dispatchEvent(new Event('webglcontextrestored'));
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

    expect(errors).toEqual([]);
  });
});
