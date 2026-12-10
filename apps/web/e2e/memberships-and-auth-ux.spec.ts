import { expect, test, type Page } from '@playwright/test';
import { loginViaUi } from './helpers';

async function advanceDeckDown(page: Page) {
  await page.evaluate(() => {
    const vp = document.querySelector('[data-testid="fitcore-deck-viewport"]') as HTMLElement | null;
    if (vp && vp.scrollHeight > vp.clientHeight + 10) {
      vp.scrollTop = vp.scrollHeight;
    }
  });
  await page.waitForTimeout(220);
  await page.mouse.wheel(0, 360);
}

async function advanceDeckUp(page: Page) {
  await page.evaluate(() => {
    const vp = document.querySelector('[data-testid="fitcore-deck-viewport"]') as HTMLElement | null;
    if (vp) {
      vp.scrollTop = 0;
    }
  });
  await page.waitForTimeout(220);
  await page.mouse.wheel(0, -360);
}

test.describe('Memberships Progressive Lazy-Load (Tier A), 2-Tab Voucher Popup & Email/Google Auth UX', () => {
  test('Memberships loads 2x3 plans above fold, defers voucher & bottom 0đ trial until scroll, and opens 2-tab voucher popup', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 850 });
    await page.goto('/memberships', { waitUntil: 'networkidle' });

    // 1. Stage 1 above the fold: 2-Tab Core Plans (3 Gym cards, 3 PT cards) + bold active state
    const gymTab = page.getByTestId('tab-plans-gym');
    const ptTab = page.getByTestId('tab-plans-pt');
    await expect(gymTab).toBeVisible();
    await expect(gymTab).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('plan-card')).toHaveCount(3);

    // Verify 2-tab pricing buttons have clean spacing (>= 8px gap, never flush!)
    const gymBox = await gymTab.boundingBox();
    const ptBox = await ptTab.boundingBox();
    expect(gymBox).not.toBeNull();
    expect(ptBox).not.toBeNull();
    expect(ptBox!.x - (gymBox!.x + gymBox!.width)).toBeGreaterThanOrEqual(8);

    // Bottom 0đ trial section MUST NOT be mounted before scrolling down
    await expect(page.getByTestId('bottom-trial-section')).toHaveCount(0);

    // Switch to Tab 2 (PT 1:1) -> 3 PT cards & active attribute moves, zero grid height jump
    const gymGridBox = await page.getByTestId('plans-grid').boundingBox();
    expect(gymGridBox).not.toBeNull();
    await ptTab.click();
    await expect(ptTab).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('plan-card')).toHaveCount(3);
    await expect(page.getByTestId('plans-grid')).toContainText('PT 1:1');
    const ptGridBox = await page.getByTestId('plans-grid').boundingBox();
    expect(ptGridBox).not.toBeNull();
    expect(Math.abs(ptGridBox!.height - gymGridBox!.height)).toBeLessThanOrEqual(2);

    // 2. Scroll down to Stage 2 -> ONLY Compact Scrollable Voucher Box mounts (Stage 1 unmounts, Stage 3 still unmounted)
    await advanceDeckDown(page);
    const compactVoucherBox = page.getByTestId('compact-voucher-box');
    await expect(compactVoucherBox).toBeVisible();
    await expect(page.getByTestId('memberships-stage-1')).toHaveCount(0);
    await expect(page.getByTestId('bottom-trial-section')).toHaveCount(0);

    await page.getByTestId('open-voucher-popup-btn').click();
    const popup = page.getByTestId('voucher-popup-modal');
    await expect(popup).toBeVisible();

    const publicTab = page.getByTestId('popup-tab-public');
    const memberTab = page.getByTestId('popup-tab-member');
    await expect(publicTab).toHaveAttribute('data-active', 'true');
    await expect(popup).not.toContainText(/AUD\d{4}/);

    // Verify fixed geometry: modal y & height stay 0px locked between 5-item Guest tab and 3-item Member tab
    const publicModalBox = await popup.boundingBox();
    expect(publicModalBox).not.toBeNull();
    const publicCardHeights = await popup
      .getByTestId('fitcore-voucher-card')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(publicCardHeights.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...publicCardHeights) - Math.min(...publicCardHeights)).toBeLessThanOrEqual(2);

    await memberTab.click();
    await expect(memberTab).toHaveAttribute('data-active', 'true');
    const memberModalBox = await popup.boundingBox();
    expect(memberModalBox).not.toBeNull();
    expect(Math.abs(memberModalBox!.y - publicModalBox!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(memberModalBox!.height - publicModalBox!.height)).toBeLessThanOrEqual(1);
    const memberCardHeights = await popup
      .getByTestId('fitcore-voucher-card')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(memberCardHeights.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...memberCardHeights) - Math.min(...memberCardHeights)).toBeLessThanOrEqual(2);

    await page.getByRole('button', { name: 'Đóng kho voucher' }).click();
    await expect(popup).toHaveCount(0);

    // 3. Scroll down to Stage 3 -> ONLY 0đ Free Trial Pass & Trial Classes mount (Stage 1 & Stage 2 unmounted)
    await page.waitForTimeout(820);
    await advanceDeckDown(page);
    const trialSection = page.getByTestId('bottom-trial-section');
    await expect(trialSection).toBeVisible();
    await expect(page.getByTestId('memberships-stage-1')).toHaveCount(0);
    await expect(page.getByTestId('compact-voucher-box')).toHaveCount(0);
    await expect(trialSection).toContainText('0 ₫');
    await expect(trialSection).toContainText('NHẬN VÉ TẬP THỬ 0₫ NGAY');

    // Verify new FitTag mid-tone design (border-left 3px, NOT #0A0A0A) & zero single-word orphan in tip
    const fitTagCount = await trialSection.locator('[data-fit-tag="true"]').count();
    if (fitTagCount > 0) {
      const tagStyle = await trialSection.locator('[data-fit-tag="true"]').first().evaluate((el) => {
        const cs = window.getComputedStyle(el);
        return { bg: cs.backgroundColor, blw: parseFloat(cs.borderLeftWidth) };
      });
      // Account for Windows HiDPI (125%/150% scaling) sub-pixel border rounding (e.g. 3px -> 2.4px)
      expect(tagStyle.blw).toBeGreaterThanOrEqual(2);
      expect(tagStyle.blw).toBeLessThanOrEqual(3.5);
      expect(tagStyle.bg).not.toBe('rgb(10, 10, 10)');
    }

    const tipMetrics = await page.getByTestId('trial-tip').evaluate((el) => {
      const cs = window.getComputedStyle(el);
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = Array.from(range.getClientRects());
      const lastTop = rects.length > 0 ? rects[rects.length - 1].top : 0;
      const lineCount = new Set(rects.map((r) => Math.round(r.top))).size;
      return {
        textWrap: (cs as unknown as { textWrap?: string }).textWrap ?? 'pretty',
        lineCount,
        lastTop: Math.round(lastTop),
      };
    });
    expect(tipMetrics.lineCount).toBe(1);

    // 4. Click "XEM BÀI TẬP" on a trial session -> opens ClassSessionDetailModal with trainer & 3-stage syllabus
    const trialDetailBtn = trialSection.getByTestId('trial-session-detail-btn').first();
    await expect(trialDetailBtn).toBeVisible();
    await trialDetailBtn.click();
    const detailModal = page.getByTestId('class-session-detail-modal');
    await expect(detailModal).toBeVisible();
    await expect(detailModal.getByTestId('modal-trainer-card')).toContainText(/HLV /);
    await expect(detailModal.getByTestId('modal-syllabus-list')).toContainText('01 •');
    await page.getByRole('button', { name: 'Đóng chi tiết buổi học' }).click();
    await expect(detailModal).toHaveCount(0);

    // 5. Scroll UP from Stage 3 -> unmounts Stage 3 and returns exclusively to Stage 2
    await page.waitForTimeout(820);
    await advanceDeckUp(page);
    await expect(page.getByTestId('compact-voucher-box')).toBeVisible();
    await expect(page.getByTestId('bottom-trial-section')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('/verify-email handles invalid token gracefully and /login?mode=register shows 0px Google button + Gmail OTP gate', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/verify-email?token=invalid-e2e-token', { waitUntil: 'networkidle' });
    await expect(page.getByRole('link', { name: /QUAY LẠI ĐĂNG NHẬP|ĐĂNG NHẬP/i })).toBeVisible();

    await page.goto('/login?mode=register', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('google-auth-btn')).toBeVisible();

    await page.locator('#email').fill('khach.test.otp@gmail.com');
    await expect(page.getByTestId('send-register-otp-btn')).toBeVisible();
    await expect(page.locator('#registerOtp')).toBeVisible();

    // 5. Scroll UP from Stage 3 -> unmounts Stage 3 and returns exclusively to Stage 2
    await page.waitForTimeout(820);
    await advanceDeckUp(page);
    await expect(page.getByTestId('compact-voucher-box')).toBeVisible();
    await expect(page.getByTestId('bottom-trial-section')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('Universal 0px Brutalist outer-only FX & opposite-contrast colors apply cleanly with zero inner borders', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 850 });
    await loginViaUi(page, 'trainer@gmail.com', '12345678', /\/trainer$/);
    await page.goto('/trainer/profile', { waitUntil: 'networkidle' });

    // 0. NotificationBell Popover stays 0px locked in height/y when toggling Tất cả <-> Chưa đọc
    const visibleBell = page.locator('[data-testid="notification-bell"]:visible').first();
    await expect(visibleBell).toBeVisible();
    await visibleBell.click();
    const bellPopover = page.getByTestId('notification-popover');
    await expect(bellPopover).toBeVisible();
    const allBellBox = await bellPopover.boundingBox();
    expect(allBellBox).not.toBeNull();
    await bellPopover.getByTestId('notification-tab-unread').click();
    const unreadBellBox = await bellPopover.boundingBox();
    expect(unreadBellBox).not.toBeNull();
    expect(Math.abs(unreadBellBox!.y - allBellBox!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(unreadBellBox!.height - allBellBox!.height)).toBeLessThanOrEqual(1);
    await visibleBell.click();
    await expect(bellPopover).toHaveCount(0);

    // 1. Active sidebar link on dark aside -> Ember Orange outer ring + shadow, bold 900, ZERO inset
    const activeSidebarLink = page.locator('aside nav a', { hasText: 'Hồ sơ & Đánh giá' });
    await expect(activeSidebarLink).toHaveAttribute('data-active', 'true');
    const activeStyles = await activeSidebarLink.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return { boxShadow: cs.boxShadow, fontWeight: Number(cs.fontWeight) };
    });
    expect(activeStyles.boxShadow).toContain('rgb(255, 85, 0)');
    expect(activeStyles.boxShadow).not.toContain('inset');
    expect(activeStyles.fontWeight).toBeGreaterThanOrEqual(800);

    // 2. Hovered inactive sidebar link on dark aside -> Pure White opposite-contrast outer border, ZERO inset
    const otherSidebarLink = page.locator('aside nav a', { hasText: 'Lớp học & Điểm danh' });
    await otherSidebarLink.hover();
    await expect
      .poll(() => otherSidebarLink.evaluate((el) => window.getComputedStyle(el).boxShadow))
      .toContain('rgb(255, 255, 255)');
    const hoverShadow = await otherSidebarLink.evaluate((el) => window.getComputedStyle(el).boxShadow);
    expect(hoverShadow).not.toContain('inset');

    // 3. Orange upload label on white form -> Black #0A0A0A opposite-contrast outer border, ZERO inset
    const uploadLabel = page.locator('label', { hasText: 'TẢI ẢNH CHÂN DUNG' });
    await uploadLabel.hover();
    await expect
      .poll(() => uploadLabel.evaluate((el) => window.getComputedStyle(el).boxShadow))
      .toContain('rgb(10, 10, 10)');
    const labelShadow = await uploadLabel.evaluate((el) => window.getComputedStyle(el).boxShadow);
    expect(labelShadow).not.toContain('inset');

    // 4. Solid Black submit button on white form -> Ember Orange #FF5500 opposite-contrast outer border, ZERO inset
    const saveBtn = page.locator('button', { hasText: 'LƯU HỒ SƠ HLV' });
    await saveBtn.scrollIntoViewIfNeeded();
    await saveBtn.hover();
    await expect
      .poll(() => saveBtn.evaluate((el) => window.getComputedStyle(el).boxShadow))
      .toContain('rgb(255, 85, 0)');
    const saveShadow = await saveBtn.evaluate((el) => window.getComputedStyle(el).boxShadow);
    expect(saveShadow).not.toContain('inset');

    // 5. /trainers card -> hovering portrait inside card produces ZERO inner border on photo link, ONLY outer card frame
    await page.goto('/trainers', { waitUntil: 'networkidle' });
    const firstTrainerCard = page.locator('article').first();
    await expect(firstTrainerCard).toBeVisible();
    const portraitLink = firstTrainerCard.locator('a.fc-no-brutal').first();
    await portraitLink.hover();
    await expect
      .poll(() => firstTrainerCard.evaluate((el) => window.getComputedStyle(el).boxShadow))
      .toContain('rgb(255, 85, 0)');
    const trainerCardFx = await firstTrainerCard.evaluate((el) => {
      const cardShadow = window.getComputedStyle(el).boxShadow;
      const innerLink = el.querySelector('a.fc-no-brutal');
      const innerShadow = innerLink ? window.getComputedStyle(innerLink).boxShadow : 'missing';
      return { cardShadow, innerShadow };
    });
    expect(trainerCardFx.innerShadow).toBe('none');
    expect(trainerCardFx.cardShadow).toContain('rgb(255, 85, 0)');

    // Orange CTA button inside dark trainer card -> Pure White opposite-contrast outer border, ZERO inset
    const trainerCta = firstTrainerCard.locator('a', { hasText: 'XEM ĐÁNH GIÁ & BOOK PT' });
    await trainerCta.hover();
    await expect
      .poll(() => trainerCta.evaluate((el) => window.getComputedStyle(el).boxShadow))
      .toContain('rgb(255, 255, 255)');
    const ctaShadow = await trainerCta.evaluate((el) => window.getComputedStyle(el).boxShadow);
    expect(ctaShadow).not.toContain('inset');

    // 6. /memberships PublicHeader -> active GÓI TẬP orange + bold 900; hovered HLV white; ZERO inset
    await page.goto('/memberships', { waitUntil: 'networkidle' });
    const activeHeaderLink = page.locator('header nav a', { hasText: 'GÓI TẬP' });
    await expect(activeHeaderLink).toHaveAttribute('data-active', 'true');
    const headerStyles = await activeHeaderLink.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return { boxShadow: cs.boxShadow, fontWeight: Number(cs.fontWeight) };
    });
    expect(headerStyles.boxShadow).toContain('rgb(255, 85, 0)');
    expect(headerStyles.boxShadow).not.toContain('inset');
    expect(headerStyles.fontWeight).toBeGreaterThanOrEqual(800);

    const hlvHeaderLink = page.locator('header nav a', { hasText: 'HLV' });
    await hlvHeaderLink.hover();
    await expect
      .poll(() => hlvHeaderLink.evaluate((el) => window.getComputedStyle(el).boxShadow))
      .toContain('rgb(255, 255, 255)');
    const hlvShadow = await hlvHeaderLink.evaluate((el) => window.getComputedStyle(el).boxShadow);
    expect(hlvShadow).not.toContain('inset');
  });

  test('All public pages enforce exclusive single-section 2-way wheel deck (only 1 section mounted at a time, never stacked)', async ({
    page,
  }) => {
    // Test exact Windows 11 Edge laptop inner viewport (1366x600 after bookmarks + tab bar)
    await page.setViewportSize({ width: 1366, height: 600 });

    // 1. /spaces: 5 human physical wheel notches spaced 180ms apart MUST unmount Section 01 and display ONLY Section 02
    await page.goto('/spaces', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('fitcore-section-deck')).toHaveAttribute(
      'data-active-section-index',
      '0'
    );
    await expect(page.getByTestId('story-section-01')).toBeVisible();
    await expect(page.getByTestId('story-section-02')).toHaveCount(0);
    await expect(page.getByTestId('story-section-03')).toHaveCount(0);
    await expect(page.getByTestId('story-section-04')).toHaveCount(0);

    for (let i = 0; i < 5; i += 1) {
      await page.mouse.wheel(0, 220);
      await page.waitForTimeout(180);
    }
    await expect(page.getByTestId('story-section-01')).toHaveCount(0);
    await expect(page.getByTestId('story-section-02')).toBeVisible();
    await expect(page.getByTestId('story-section-03')).toHaveCount(0);
    await expect(page.getByTestId('story-section-04')).toHaveCount(0);

    // Pause until deck idle lock expires -> wheel down -> unmounts 02, shows ONLY 03
    await page.waitForTimeout(820);
    await page.mouse.wheel(0, 320);
    await expect(page.getByTestId('story-section-02')).toHaveCount(0);
    await expect(page.getByTestId('story-section-03')).toBeVisible();
    await expect(page.getByTestId('story-section-04')).toHaveCount(0);

    // Pause until idle -> wheel UP -> unmounts 03, returns to ONLY 02
    await page.waitForTimeout(820);
    await page.mouse.wheel(0, -320);
    await expect(page.getByTestId('story-section-03')).toHaveCount(0);
    await expect(page.getByTestId('story-section-02')).toBeVisible();

    // Jump via left floating Swiss Index Rail directly to Section 04 -> unmounts 02, shows ONLY 04
    await page.getByRole('button', { name: 'Chuyển đến Section 04' }).click();
    await expect(page.getByTestId('story-section-02')).toHaveCount(0);
    await expect(page.getByTestId('story-section-04')).toBeVisible();

    // 2. / (Home): 5 wheel notches opens ONLY Reviews (unmounts Hero, never cascades to Metrics); next notch opens ONLY Metrics
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('hero-tab-1')).toBeVisible();
    await expect(page.getByTestId('home-reviews-section')).toHaveCount(0);
    await expect(page.getByTestId('home-metrics-section')).toHaveCount(0);

    for (let i = 0; i < 5; i += 1) {
      await page.mouse.wheel(0, 220);
      await page.waitForTimeout(180);
    }
    await expect(page.getByTestId('hero-tab-1')).toHaveCount(0);
    await expect(page.getByTestId('home-reviews-section')).toBeVisible();
    await expect(page.getByTestId('home-metrics-section')).toHaveCount(0);

    await page.waitForTimeout(820);
    await page.mouse.wheel(0, 360);
    await expect(page.getByTestId('home-reviews-section')).toHaveCount(0);
    await expect(page.getByTestId('home-metrics-section')).toBeVisible();

    // Wheel UP returns to ONLY Reviews
    await page.waitForTimeout(820);
    await page.mouse.wheel(0, -360);
    await expect(page.getByTestId('home-metrics-section')).toHaveCount(0);
    await expect(page.getByTestId('home-reviews-section')).toBeVisible();

    // 3. /trainers: Exclusively mounts 1 row of 3 PT cards per section (Row 0 -> Row 1 -> Row 2)
    await page.goto('/trainers', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('trainer-row-0')).toBeVisible();
    await expect(page.locator('article')).toHaveCount(3);
    await expect(page.getByTestId('trainer-row-1')).toHaveCount(0);
    await expect(page.getByTestId('trainer-row-2')).toHaveCount(0);

    await advanceDeckDown(page);
    await expect(page.getByTestId('trainer-row-0')).toHaveCount(0);
    await expect(page.getByTestId('trainer-row-1')).toBeVisible();
    await expect(page.locator('article')).toHaveCount(3);
    await expect(page.getByTestId('trainer-row-2')).toHaveCount(0);

    await page.waitForTimeout(820);
    await advanceDeckDown(page);
    await expect(page.getByTestId('trainer-row-1')).toHaveCount(0);
    await expect(page.getByTestId('trainer-row-2')).toBeVisible();
    const row2Count = await page.locator('article').count();
    expect(row2Count).toBeGreaterThanOrEqual(1);

    // 4. /community: Scrollbars stay hidden globally while exclusive deck switches Stage 1 -> Stage 2 CTA
    await page.goto('/community', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('community-bottom-cta')).toHaveCount(0);
    const scrollCheck = await page.evaluate(() => {
      const rootSb = window.getComputedStyle(document.documentElement).scrollbarWidth;
      const innerEl = document.querySelector('.fitcore-scroll');
      const innerSb = innerEl ? window.getComputedStyle(innerEl).scrollbarWidth : 'none';
      return { rootSb, innerSb };
    });
    expect(scrollCheck.rootSb).toBe('none');
    expect(scrollCheck.innerSb).toBe('none');

    await advanceDeckDown(page);
    await expect(page.getByTestId('community-bottom-cta')).toBeVisible();
    await expect(page.locator('#gym-articles')).toHaveCount(0);
  });
});
