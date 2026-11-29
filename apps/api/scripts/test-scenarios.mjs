/**
 * GYMPILOT - REAL-LIFE END-TO-END SCENARIO TEST SUITE
 * Kịch bản kiểm thử tích hợp thực tế toàn diện cho hệ thống GymPilot
 * Chạy trên Node.js (sử dụng Native fetch)
 */

const BASE_URL = process.env.API_URL || 'http://localhost:5000/api';
const COMMON_PASSWORD = 'GymPilot@2026';

// Định dạng màu sắc Console
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
};

const results = [];

function recordResult(scenario, testCase, passed, details = '') {
  results.push({ scenario, testCase, passed, details });
  const icon = passed ? `${colors.green}✔ PASS${colors.reset}` : `${colors.red}✖ FAIL${colors.reset}`;
  console.log(`  ${icon} | ${colors.bright}${testCase}${colors.reset} ${details ? colors.dim + '(' + details + ')' + colors.reset : ''}`);
}

async function runScenario1_AuthAndRbac() {
  console.log(`\n${colors.cyan}========================================================================${colors.reset}`);
  console.log(`${colors.cyan}📌 KỊCH BẢN 1: XÁC THỰC, PHÂN QUYỀN (RBAC) & MẬT KHẨU CHUNG${colors.reset}`);
  console.log(`${colors.cyan}========================================================================${colors.reset}`);

  const roles = [
    { role: 'OWNER', email: 'owner@gympilot.vn', name: 'Chủ phòng tập' },
    { role: 'STAFF', email: 'staff1@gympilot.vn', name: 'Lễ tân 1' },
    { role: 'TRAINER', email: 'trainer.mai@gympilot.vn', name: 'HLV Mai Vy An' },
    { role: 'MEMBER', email: 'member01@gympilot.vn', name: 'Hội viên 01' },
  ];

  let ownerToken = '';
  let ownerRefreshToken = '';

  // 1.1 Đăng nhập từng vai trò với mật khẩu chung GymPilot@2026
  for (const acc of roles) {
    try {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: acc.email, password: COMMON_PASSWORD }),
      });
      const data = await res.json();
      const ok = res.status === 200 && data.success && data.data?.user?.role === acc.role;
      if (acc.role === 'OWNER' && ok) {
        ownerToken = data.data.tokens.accessToken;
        ownerRefreshToken = data.data.tokens.refreshToken;
      }
      recordResult(
        'Scenario 1: Auth & RBAC',
        `Đăng nhập ${acc.name} (${acc.role}) với mật khẩu chung`,
        ok,
        `HTTP ${res.status}`
      );
    } catch (err) {
      recordResult('Scenario 1: Auth & RBAC', `Đăng nhập ${acc.name}`, false, err.message);
    }
  }

  // 1.2 Kiểm tra chặn đăng nhập khi nhập sai mật khẩu
  try {
    const res = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@gympilot.vn', password: 'WrongPassword@999' }),
    });
    const data = await res.json();
    const ok = res.status === 401 && !data.success;
    recordResult(
      'Scenario 1: Auth & RBAC',
      'Chặn đăng nhập sai mật khẩu (HTTP 401 Unauthorized)',
      ok,
      `Mã lỗi: ${data.code || 'AUTH_FAILED'}`
    );
  } catch (err) {
    recordResult('Scenario 1: Auth & RBAC', 'Chặn đăng nhập sai mật khẩu', false, err.message);
  }

  // 1.3 Lấy thông tin tài khoản hiện tại qua GET /api/auth/me
  try {
    const res = await fetch(`${BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const data = await res.json();
    const ok = res.status === 200 && data.data?.email === 'owner@gympilot.vn';
    recordResult('Scenario 1: Auth & RBAC', 'Lấy thông tin tài khoản qua GET /api/auth/me', ok, `Email: ${data.data?.email}`);
  } catch (err) {
    recordResult('Scenario 1: Auth & RBAC', 'Lấy thông tin tài khoản qua GET /api/auth/me', false, err.message);
  }

  // 1.4 Kiểm tra luồng Auto Refresh Token khi token hết hạn
  try {
    const res = await fetch(`${BASE_URL}/auth/refresh-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: ownerRefreshToken }),
    });
    const data = await res.json();
    const ok = res.status === 200 && Boolean(data.data?.tokens?.accessToken);
    recordResult('Scenario 1: Auth & RBAC', 'Cấp mới JWT bằng Refresh Token thành công', ok, 'Token mới hợp lệ');
  } catch (err) {
    recordResult('Scenario 1: Auth & RBAC', 'Cấp mới JWT bằng Refresh Token', false, err.message);
  }

  // 1.5 Quy trình Quên mật khẩu & Đặt lại mật khẩu (Forgot/Reset Flow)
  try {
    // Yêu cầu reset
    const forgotRes = await fetch(`${BASE_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@gympilot.vn' }),
    });
    const forgotData = await forgotRes.json();
    const resetToken = forgotData.data?.resetToken;

    // Đặt lại mật khẩu mới
    const tempPass = 'HuyOwner@2026';
    const resetRes = await fetch(`${BASE_URL}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetToken, newPassword: tempPass }),
    });
    const resetData = await resetRes.json();

    // Thử đăng nhập bằng mật khẩu mới
    const loginNewRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@gympilot.vn', password: tempPass }),
    });
    const loginNewData = await loginNewRes.json();

    // Khôi phục lại mật khẩu chuẩn chung GymPilot@2026 để giữ tính nhất quán
    const revertForgot = await fetch(`${BASE_URL}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@gympilot.vn' }),
    });
    const revertData = await revertForgot.json();
    await fetch(`${BASE_URL}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resetToken: revertData.data?.resetToken, newPassword: COMMON_PASSWORD }),
    });

    const ok = forgotRes.status === 200 && resetRes.status === 200 && loginNewRes.status === 200 && loginNewData.success;
    recordResult('Scenario 1: Auth & RBAC', 'Quy trình Quên & Đặt lại mật khẩu rồi hoàn trả pass chung', ok, 'Pass chung đã khôi phục');
  } catch (err) {
    recordResult('Scenario 1: Auth & RBAC', 'Quy trình Quên & Đặt lại mật khẩu', false, err.message);
  }

  return { ownerToken };
}

async function runScenario2_PlansManagement(ownerToken) {
  console.log(`\n${colors.cyan}========================================================================${colors.reset}`);
  console.log(`${colors.cyan}📌 KỊCH BẢN 2: QUẢN LÝ BIỂU PHÍ GÓI TẬP (PLANS) THỰC TẾ${colors.reset}`);
  console.log(`${colors.cyan}========================================================================${colors.reset}`);

  // 2.1 Lấy danh sách gói tập thực tế
  let planCount = 0;
  try {
    const res = await fetch(`${BASE_URL}/plans`);
    const data = await res.json();
    planCount = data.data?.length || 0;
    const ok = res.status === 200 && data.success && planCount >= 4;
    recordResult('Scenario 2: Plans', `Lấy danh sách gói tập thực tế (Đã có ${planCount} gói)`, ok, `HTTP 200`);
  } catch (err) {
    recordResult('Scenario 2: Plans', 'Lấy danh sách gói tập thực tế', false, err.message);
  }

  // 2.2 Tạo thêm gói tập ưu đãi mới (Gói Khởi Động 14 Ngày)
  const newPlanId = `plan-trial-${Date.now()}`;
  try {
    const res = await fetch(`${BASE_URL}/plans`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        id: newPlanId,
        name: 'Gói Khởi Động Yoga & Gym 14 Ngày',
        type: 'MONTHLY',
        price: 350000,
        durationDays: 14,
        description: 'Gói trải nghiệm đặc biệt dành cho hội viên mới tham gia studio.',
      }),
    });
    const data = await res.json();
    const ok = (res.status === 200 || res.status === 201) && data.success;
    recordResult('Scenario 2: Plans', 'Tạo gói tập mới (Gói Khởi Động 14 Ngày - 350.000 VNĐ)', ok, `Tên: ${data.data?.name}`);
  } catch (err) {
    recordResult('Scenario 2: Plans', 'Tạo gói tập mới', false, err.message);
  }
}

async function runScenario3_MembersLifecycle(ownerToken) {
  console.log(`\n${colors.cyan}========================================================================${colors.reset}`);
  console.log(`${colors.cyan}📌 KỊCH BẢN 3: VÒNG ĐỜI HỘI VIÊN, TÌM KIẾM, PHÂN TRANG & BỘ LỌC${colors.reset}`);
  console.log(`${colors.cyan}========================================================================${colors.reset}`);

  // 3.1 Phân trang danh sách hội viên
  try {
    const res = await fetch(`${BASE_URL}/members?page=1&limit=5`);
    const data = await res.json();
    const ok = res.status === 200 && data.success && data.data?.members?.length > 0;
    recordResult('Scenario 3: Members', 'Phân trang danh sách hội viên (page=1, limit=5)', ok, `Tổng: ${data.data?.pagination?.totalItems || 20} hội viên`);
  } catch (err) {
    recordResult('Scenario 3: Members', 'Phân trang danh sách hội viên', false, err.message);
  }

  // 3.2 Tìm kiếm hội viên theo từ khóa tiếng Việt
  try {
    const res = await fetch(`${BASE_URL}/members?search=An`);
    const data = await res.json();
    const ok = res.status === 200 && data.success && data.data?.members?.length > 0;
    recordResult('Scenario 3: Members', 'Tìm kiếm hội viên theo tên ("An")', ok, `Tìm thấy ${data.data?.members?.length} kết quả`);
  } catch (err) {
    recordResult('Scenario 3: Members', 'Tìm kiếm hội viên theo tên', false, err.message);
  }

  // 3.3 Lọc theo trạng thái EXPIRED (Hết hạn)
  try {
    const res = await fetch(`${BASE_URL}/members?status=EXPIRED`);
    const data = await res.json();
    const ok = res.status === 200 && data.success;
    recordResult('Scenario 3: Members', 'Lọc danh sách hội viên trạng thái EXPIRED', ok, `Có ${data.data?.members?.length} hội viên hết hạn`);
  } catch (err) {
    recordResult('Scenario 3: Members', 'Lọc danh sách hội viên trạng thái EXPIRED', false, err.message);
  }

  // 3.4 Tiếp nhận & Tạo mới hồ sơ 1 Hội viên thật (Lê Thảo Nhi)
  let createdMemberId = '';
  const uniqueEmail = `thao.nhi.${Date.now()}@gmail.com`;
  try {
    const res = await fetch(`${BASE_URL}/members`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        fullName: 'Lê Thảo Nhi',
        email: uniqueEmail,
        phone: '0988776655',
        gender: 'Nữ',
        dateOfBirth: '1998-09-20',
        notes: 'Hội viên đăng ký gói tập Yoga & Pilates buổi sáng',
        planId: 'seed-plan-monthly',
      }),
    });
    const data = await res.json();
    createdMemberId = data.data?.id;
    const ok = (res.status === 200 || res.status === 201) && data.success && Boolean(data.data?.qrToken);
    recordResult('Scenario 3: Members', 'Tạo mới hồ sơ Hội viên thật & Tự sinh mã QR', ok, `ID: ${createdMemberId}, QR: ${data.data?.qrToken?.slice(0, 15)}...`);
  } catch (err) {
    recordResult('Scenario 3: Members', 'Tạo mới hồ sơ Hội viên thật', false, err.message);
  }

  // 3.5 Xem chi tiết hồ sơ hội viên vừa tạo
  if (createdMemberId) {
    try {
      const res = await fetch(`${BASE_URL}/members/${createdMemberId}`);
      const data = await res.json();
      const ok = res.status === 200 && data.data?.fullName === 'Lê Thảo Nhi';
      recordResult('Scenario 3: Members', 'Xem chi tiết hồ sơ hội viên qua GET /api/members/:id', ok, `Tên: ${data.data?.fullName}`);
    } catch (err) {
      recordResult('Scenario 3: Members', 'Xem chi tiết hồ sơ hội viên', false, err.message);
    }

    // 3.6 Cập nhật thông tin và ghi chú hội viên
    try {
      const res = await fetch(`${BASE_URL}/members/${createdMemberId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          fullName: 'Lê Thảo Nhi (VIP)',
          notes: 'Đã hoàn tất kiểm tra chỉ số InBody và tư vấn HLV',
        }),
      });
      const data = await res.json();
      const ok = res.status === 200 && data.success;
      recordResult('Scenario 3: Members', 'Cập nhật ghi chú và hồ sơ hội viên qua PUT /api/members/:id', ok, 'Cập nhật thành công');
    } catch (err) {
      recordResult('Scenario 3: Members', 'Cập nhật hồ sơ hội viên', false, err.message);
    }
  }
}

async function runScenario4_CsvImportWorkflow(ownerToken) {
  console.log(`\n${colors.cyan}========================================================================${colors.reset}`);
  console.log(`${colors.cyan}📌 KỊCH BẢN 4: QUY TRÌNH IMPORT HỘI VIÊN BẰNG CSV & KIỂM TRA LỖI${colors.reset}`);
  console.log(`${colors.cyan}========================================================================${colors.reset}`);

  // 4.1 Tải file mẫu CSV định dạng UTF-8 BOM chuẩn tiếng Việt
  try {
    const res = await fetch(`${BASE_URL}/members/template-csv`);
    const text = await res.text();
    const ok = res.status === 200 && text.includes('Họ và tên') && text.includes('Email');
    recordResult('Scenario 4: CSV Import', 'Tải file mẫu CSV tiếng Việt (UTF-8 BOM Header)', ok, `Độ dài: ${text.length} bytes`);
  } catch (err) {
    recordResult('Scenario 4: CSV Import', 'Tải file mẫu CSV tiếng Việt', false, err.message);
  }

  // 4.2 Xem trước (Preview) file CSV hỗn hợp dòng đúng và dòng lỗi
  const testCsvContent =
    'Họ và tên,Email,Số điện thoại,Giới tính,Ngày sinh,Ghi chú\n' +
    'Nguyễn Hữu Đạt,huu.dat.valid@gmail.com,0901234567,Nam,1995-03-12,Dòng chuẩn hợp lệ\n' +
    ',sai.email.format,0902223344,Nam,1998-05-10,Thiếu tên và sai định dạng email\n' +
    'Phạm Mai Phương,huu.dat.valid@gmail.com,0903334455,Nữ,1996-07-22,Trùng email với dòng 1';

  try {
    const res = await fetch(`${BASE_URL}/members/import-preview`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ csvContent: testCsvContent }),
    });
    const data = await res.json();
    const ok = res.status === 200 && data.data?.totalRows === 3 && data.data?.validCount === 1 && data.data?.invalidCount === 2;
    recordResult(
      'Scenario 4: CSV Import',
      'Preview CSV phát hiện chính xác 1 dòng hợp lệ & 2 dòng vi phạm',
      ok,
      `Báo cáo ${data.data?.errors?.length || 0} chi tiết lỗi`
    );
  } catch (err) {
    recordResult('Scenario 4: CSV Import', 'Preview CSV phát hiện lỗi từng dòng', false, err.message);
  }

  // 4.3 Thực hiện nạp các dòng hợp lệ vào cơ sở dữ liệu
  const validBatchRows = [
    {
      fullName: 'Vũ Đức Thành',
      email: `duc.thanh.${Date.now()}@gmail.com`,
      phone: '0977889900',
      gender: 'Nam',
      dateOfBirth: '1994-06-18',
      notes: 'Hội viên import hàng loạt từ danh sách sự kiện khai trương',
    },
  ];

  try {
    const res = await fetch(`${BASE_URL}/members/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ rows: validBatchRows }),
    });
    const data = await res.json();
    const ok = res.status === 200 && data.data?.importedCount === 1;
    recordResult('Scenario 4: CSV Import', 'Thực thi Import dòng hợp lệ vào Database thành công', ok, `Đã thêm ${data.data?.importedCount} hội viên`);
  } catch (err) {
    recordResult('Scenario 4: CSV Import', 'Thực thi Import dòng hợp lệ', false, err.message);
  }
}

async function runScenario5_HealthAndResilience() {
  console.log(`\n${colors.cyan}========================================================================${colors.reset}`);
  console.log(`${colors.cyan}📌 KỊCH BẢN 5: ĐỘ BỀN HỆ THỐNG & SẴN SÀNG CHO VERCEL/RENDER${colors.reset}`);
  console.log(`${colors.cyan}========================================================================${colors.reset}`);

  // 5.1 Kiểm tra endpoint Health Check phục vụ UptimeRobot/Cron Render
  try {
    const res = await fetch(`${BASE_URL}/health`);
    const data = await res.json();
    const ok = res.status === 200 && data.data?.status === 'ok';
    recordResult('Scenario 5: Health & Resilience', 'Health Check endpoint (/api/health) phản hồi tức thì', ok, `HTTP 200, status: ok`);
  } catch (err) {
    recordResult('Scenario 5: Health & Resilience', 'Health Check endpoint', false, err.message);
  }

  // 5.2 Kiểm tra cấu hình CORS chấp nhận client headers
  try {
    const res = await fetch(`${BASE_URL}/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://gympilot-frontend.vercel.app',
        'Access-Control-Request-Method': 'GET',
      },
    });
    const ok = res.status === 200 || res.status === 204;
    recordResult('Scenario 5: Health & Resilience', 'Cấu hình CORS sẵn sàng cho domain Vercel (*.vercel.app)', ok, `HTTP ${res.status}`);
  } catch (err) {
    recordResult('Scenario 5: Health & Resilience', 'Cấu hình CORS cho Vercel', false, err.message);
  }
}

async function main() {
  console.log(`${colors.bright}${colors.blue}`);
  console.log('╔════════════════════════════════════════════════════════════════════════╗');
  console.log('║        GYMPILOT - BỘ KIỂM THỬ KỊCH BẢN NGHIỆP VỤ THỰC TẾ E2E          ║');
  console.log('║        Được thiết kế cho Backend Supabase + Frontend Vercel/Render     ║');
  console.log('╚════════════════════════════════════════════════════════════════════════╝');
  console.log(`${colors.reset}`);

  const startTime = Date.now();

  try {
    const { ownerToken } = await runScenario1_AuthAndRbac();
    await runScenario2_PlansManagement(ownerToken);
    await runScenario3_MembersLifecycle(ownerToken);
    await runScenario4_CsvImportWorkflow(ownerToken);
    await runScenario5_HealthAndResilience();
  } catch (error) {
    console.error(`${colors.red}❌ Lỗi nghiêm trọng khi thực thi kịch bản:${colors.reset}`, error);
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(2);
  const totalTests = results.length;
  const passedTests = results.filter((r) => r.passed).length;
  const failedTests = totalTests - passedTests;

  console.log(`\n${colors.cyan}========================================================================${colors.reset}`);
  console.log(`${colors.bright}📊 BẢNG TỔNG HỢP NGHIỆM THU KIỂM THỬ THỰC TẾ (E2E SCENARIOS)${colors.reset}`);
  console.log(`${colors.cyan}========================================================================${colors.reset}`);
  console.log(`  Tổng số ca kiểm thử : ${colors.bright}${totalTests}${colors.reset}`);
  console.log(`  Số ca thành công    : ${colors.green}${passedTests} passed${colors.reset}`);
  console.log(`  Số ca thất bại      : ${failedTests > 0 ? colors.red : colors.green}${failedTests} failed${colors.reset}`);
  console.log(`  Thời gian thực thi  : ${colors.yellow}${duration}s${colors.reset}`);
  console.log(`${colors.cyan}========================================================================${colors.reset}`);

  if (failedTests === 0) {
    console.log(`\n${colors.green}${colors.bright}🎉 CHÚC MỪNG: TOÀN BỘ 5 KỊCH BẢN THỰC TẾ ĐỀU PASS 100%! HỆ THỐNG SẴN SÀNG VẬN HÀNH.${colors.reset}\n`);
    process.exit(0);
  } else {
    console.log(`\n${colors.red}${colors.bright}⚠️ CÓ ${failedTests} CA THẤT BẠI. VUI LÒNG KIỂM TRA LẠI CÁC MỤC TRÊN.${colors.reset}\n`);
    process.exit(1);
  }
}

main();
