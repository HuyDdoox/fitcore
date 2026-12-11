import { expect, test, type Page } from '@playwright/test';
import { loginViaUi } from './helpers';

async function assertFitsOneView(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const vp = document.querySelector(
            '[data-testid="fitcore-deck-viewport"]'
          ) as HTMLElement | null;
          if (!vp) return 9999;
          return vp.scrollHeight - vp.clientHeight;
        }),
      { timeout: 4000 }
    )
    .toBeLessThanOrEqual(4);
}

test.describe('Memberships Progressive Lazy-Load (Tier A), 2-Tab Voucher Popup & Email/Google Auth UX', () => {
  test('Memberships renders continuous scroll page (no section deck), 2x3 core plans, 2-tab voucher popup, and 0đ trial syllabus', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 850 });
    await page.goto('/memberships', { waitUntil: 'networkidle' });

    // 0. /memberships uses natural continuous scroll (NO FitCoreSectionDeck / left rail)
    await expect(page.getByTestId('fitcore-section-deck')).toHaveCount(0);
    await expect(page.getByTestId('deck-side-rail')).toHaveCount(0);

    // All 3 main sections + PublicFooter are mounted continuously on the page
    await expect(page.getByTestId('memberships-stage-1')).toBeVisible();
    await expect(page.getByTestId('compact-voucher-box')).toBeVisible();
    await expect(page.getByTestId('bottom-trial-section')).toBeVisible();
    await expect(page.locator('footer')).toBeVisible();

    // 1. 2-Tab Core Plans (3 Gym cards, 3 PT cards) + bold active state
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

    // 2. Scroll smoothly to Compact Voucher Box and verify 2-tab fixed-geometry modal
    const compactVoucherBox = page.getByTestId('compact-voucher-box');
    await compactVoucherBox.scrollIntoViewIfNeeded();
    await page.getByTestId('open-voucher-popup-btn').click();
    const popup = page.getByTestId('voucher-popup-modal');
    await expect(popup).toBeVisible();

    const publicTab = page.getByTestId('popup-tab-public');
    const memberTab = page.getByTestId('popup-tab-member');
    await expect(publicTab).toHaveAttribute('data-active', 'true');
    await expect(popup).not.toContainText(/AUD\d{4}/);

    // Verify fixed geometry: modal y & height stay 0px locked between Guest tab and Member tab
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

    // 3. Scroll smoothly to 0đ Free Trial Pass & Trial Classes section
    const trialSection = page.getByTestId('bottom-trial-section');
    await trialSection.scrollIntoViewIfNeeded();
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

    // 5. /trainers logged-in header has NO redundant sub-bar (<= 68px) & PT card reveals details ONLY on hover (0px height shift)
    await page.goto('/trainers', { waitUntil: 'networkidle' });
    await expect(page.getByText('Đang đăng nhập:')).toHaveCount(0);
    const loggedInHeaderBox = await page.locator('header').first().boundingBox();
    expect(loggedInHeaderBox).not.toBeNull();
    expect(loggedInHeaderBox!.height).toBeLessThanOrEqual(68);

    const firstTrainerCard = page.locator('article').first();
    await expect(firstTrainerCard).toBeVisible();
    const cardBoxBefore = await firstTrainerCard.boundingBox();
    expect(cardBoxBefore).not.toBeNull();

    const firstHoverDrawer = firstTrainerCard.getByTestId('trainer-hover-drawer');
    await expect
      .poll(() => firstHoverDrawer.evaluate((el) => window.getComputedStyle(el).opacity))
      .toBe('0');

    const portraitLink = firstTrainerCard.locator('a.fc-no-brutal').first();
    await portraitLink.hover();
    await expect
      .poll(() => firstHoverDrawer.evaluate((el) => window.getComputedStyle(el).opacity))
      .toBe('1');
    const cardBoxAfter = await firstTrainerCard.boundingBox();
    expect(cardBoxAfter).not.toBeNull();
    expect(Math.abs(cardBoxAfter!.height - cardBoxBefore!.height)).toBeLessThanOrEqual(1);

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

    // Orange CTA button inside dark trainer card hover drawer -> Pure White opposite-contrast outer border, ZERO inset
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

  test('Exclusive 1-section 1-view deck applies ONLY to /spaces & /equipment; /, /memberships, /trainers, /community scroll continuously with deep-links', async ({
    page,
  }) => {
    // Test exact Windows 11 Edge laptop inner viewport (1366x600 after bookmarks + tab bar)
    await page.setViewportSize({ width: 1366, height: 600 });

    // 1A. /spaces: KEEPS exclusive 1-section 1-view deck & left vertical Swiss rail
    await page.goto('/spaces', { waitUntil: 'networkidle' });
    const sideRail = page.getByTestId('deck-side-rail');
    await expect(sideRail).toBeVisible();
    const sideRailBox = await sideRail.boundingBox();
    expect(sideRailBox).not.toBeNull();
    expect(sideRailBox!.x).toBeLessThanOrEqual(32);
    await expect(
      page.getByTestId('deck-bottom-bar').locator('[data-testid^="deck-step-"]')
    ).toHaveCount(0);

    await expect(page.getByTestId('fitcore-section-deck')).toHaveAttribute(
      'data-active-section-index',
      '0'
    );
    await expect(page.getByTestId('story-section-01')).toBeVisible();
    await expect(page.getByTestId('story-section-02')).toHaveCount(0);
    await expect(page.getByTestId('story-section-03')).toHaveCount(0);
    await expect(page.getByTestId('story-section-04')).toHaveCount(0);
    await assertFitsOneView(page);

    for (let i = 0; i < 5; i += 1) {
      await page.mouse.wheel(0, 220);
      await page.waitForTimeout(180);
    }
    await expect(page.getByTestId('story-section-01')).toHaveCount(0);
    await expect(page.getByTestId('story-section-02')).toBeVisible();
    await expect(page.getByTestId('story-section-03')).toHaveCount(0);
    await expect(page.getByTestId('story-section-04')).toHaveCount(0);
    await assertFitsOneView(page);

    // Pause until deck idle lock expires -> 1 wheel notch down -> unmounts 02, shows ONLY 03
    await page.waitForTimeout(860);
    await page.mouse.wheel(0, 320);
    await expect(page.getByTestId('story-section-02')).toHaveCount(0);
    await expect(page.getByTestId('story-section-03')).toBeVisible();
    await expect(page.getByTestId('story-section-04')).toHaveCount(0);
    await assertFitsOneView(page);

    // Pause until idle -> 1 wheel notch UP -> unmounts 03, returns to ONLY 02
    await page.waitForTimeout(860);
    await page.mouse.wheel(0, -320);
    await expect(page.getByTestId('story-section-03')).toHaveCount(0);
    await expect(page.getByTestId('story-section-02')).toBeVisible();

    // Jump via left floating Swiss Index Rail directly to Section 04 -> unmounts 02, shows ONLY 04
    await page.getByRole('button', { name: 'Chuyển đến Section 04' }).click();
    await expect(page.getByTestId('story-section-02')).toHaveCount(0);
    await expect(page.getByTestId('story-section-04')).toBeVisible();
    await assertFitsOneView(page);

    // 1B. /equipment: ALSO KEEPS exclusive 1-section 1-view deck & left vertical Swiss rail
    await page.goto('/equipment', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('fitcore-section-deck')).toBeVisible();
    await expect(page.getByTestId('deck-side-rail')).toBeVisible();
    await expect(page.getByTestId('story-section-01')).toBeVisible();
    await expect(page.getByTestId('story-section-02')).toHaveCount(0);
    await assertFitsOneView(page);
    await page.mouse.wheel(0, 320);
    await expect(page.getByTestId('story-section-01')).toHaveCount(0);
    await expect(page.getByTestId('story-section-02')).toBeVisible();
    await assertFitsOneView(page);

    // 2. / (Home): Natural continuous vertical scroll (ZERO section deck / left rail; Hero auto-advances every 4s & Reviews glide seamlessly)
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('fitcore-section-deck')).toHaveCount(0);
    await expect(page.getByTestId('deck-side-rail')).toHaveCount(0);
    await expect(page.getByTestId('hero-tab-1')).toBeVisible();
    await expect(page.getByTestId('home-metrics-section')).toBeVisible();
    await expect(page.getByTestId('home-reviews-section')).toBeVisible();
    await expect(page.locator('footer')).toBeVisible();

    // Verify Hero 01-04 auto-advances after ~4s even after clicking a tab (no permanent pause lock)
    await page.getByTestId('hero-tab-2').click();
    await expect(page.getByTestId('hero-tab-2')).toHaveAttribute('data-slide-active', 'true');
    await expect(page.getByTestId('hero-active-progress')).toBeVisible();
    await expect
      .poll(() => page.getByTestId('hero-tab-3').getAttribute('data-slide-active'), {
        timeout: 6500,
      })
      .toBe('true');

    // Verify Reviews continuous horizontal marquee glides seamlessly & pauses on hover
    await page.mouse.move(8, 8);
    const reviewsSection = page.getByTestId('home-reviews-section');
    await reviewsSection.scrollIntoViewIfNeeded();
    const marqueeBelt = page.getByTestId('home-reviews-marquee');
    await expect(marqueeBelt).toBeVisible();
    const marqueeAnim = await marqueeBelt.evaluate((el) => {
      const cs = window.getComputedStyle(el);
      return {
        name: cs.animationName,
        iteration: cs.animationIterationCount,
        playState: cs.animationPlayState,
      };
    });
    expect(marqueeAnim.name).toBe('fcReviewsMarquee');
    expect(marqueeAnim.iteration).toBe('infinite');
    expect(marqueeAnim.playState).toBe('running');

    const getTranslateX = () =>
      marqueeBelt.evaluate((el) => {
        const tf = window.getComputedStyle(el).transform;
        if (!tf || tf === 'none') return 0;
        const m = new DOMMatrix(tf);
        return m.m41;
      });
    const xBefore = await getTranslateX();
    await page.waitForTimeout(420);
    const xAfter = await getTranslateX();
    expect(xAfter).toBeLessThan(xBefore);

    const reviewsBox = await reviewsSection.boundingBox();
    expect(reviewsBox).not.toBeNull();
    await page.mouse.move(reviewsBox!.x + reviewsBox!.width / 2, reviewsBox!.y + reviewsBox!.height - 80);
    await expect
      .poll(() => marqueeBelt.evaluate((el) => window.getComputedStyle(el).animationPlayState))
      .toBe('paused');

    // 3. /trainers: Natural continuous grid of ALL PT portrait cards + sticky filter bar staying pinned on scroll
    await page.goto('/trainers', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('fitcore-section-deck')).toHaveCount(0);
    await expect(page.getByTestId('deck-side-rail')).toHaveCount(0);
    const pinnedBar = page.getByTestId('trainers-pinned-filter-bar');
    await expect(pinnedBar).toBeVisible();
    const ptCount = await page.getByTestId('trainer-portrait-card').count();
    expect(ptCount).toBeGreaterThanOrEqual(6);

    await page.evaluate(() => window.scrollTo(0, 480));
    await expect
      .poll(async () => (await pinnedBar.boundingBox())?.y ?? 999)
      .toBeLessThanOrEqual(70);

    // 4. /community: Natural continuous scroll, hidden scrollbars globally, Articles + Reviews + CTA + Footer all mounted
    await page.goto('/community', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('fitcore-section-deck')).toHaveCount(0);
    await expect(page.getByTestId('deck-side-rail')).toHaveCount(0);
    await expect(page.locator('#gym-articles')).toBeVisible();
    await expect(page.locator('#member-reviews')).toBeVisible();
    await expect(page.getByTestId('community-bottom-cta')).toBeVisible();
    await expect(page.locator('footer')).toBeVisible();
    const scrollCheck = await page.evaluate(() => {
      const rootSb = window.getComputedStyle(document.documentElement).scrollbarWidth;
      const innerEl = document.querySelector('.fitcore-scroll');
      const innerSb = innerEl ? window.getComputedStyle(innerEl).scrollbarWidth : 'none';
      return { rootSb, innerSb };
    });
    expect(scrollCheck.rootSb).toBe('none');
    expect(scrollCheck.innerSb).toBe('none');

    // 5. Cross-page Deep-Link CTA verification on continuous-scroll pages
    const trialCta = page.getByTestId('cta-community-trial');
    await trialCta.scrollIntoViewIfNeeded();
    await trialCta.click();
    await expect(page).toHaveURL(/\/memberships\?section=trial/);
    await expect(page.getByTestId('bottom-trial-section')).toBeVisible();
    await expect(page.getByTestId('bottom-trial-section')).toBeInViewport();

    await page.goto('/trainers', { waitUntil: 'networkidle' });
    await page.getByTestId('trainers-view-pt-plans').click();
    await expect(page).toHaveURL(/\/memberships\?section=plans&tab=pt/);
    await expect(page.getByTestId('memberships-stage-1')).toBeVisible();
    await expect(page.getByTestId('tab-plans-pt')).toHaveAttribute('data-active', 'true');
    await expect(page.getByTestId('plans-grid')).toContainText('PT 1:1');

    await page.goto('/community?action=write-review', { waitUntil: 'networkidle' });
    await expect(page.getByText('ĐĂNG ĐÁNH GIÁ (HỘI VIÊN ĐÃ MUA GÓI)')).toBeVisible();
  });
});
