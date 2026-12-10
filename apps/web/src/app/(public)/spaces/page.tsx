'use client';

import { useEffect, useState } from 'react';
import type { ApiResponse } from '@gympilot/shared';
import {
  FullPageStoryShowcase,
  type BranchHighlight,
  type StorySection,
} from '@/components/public/FullPageStoryShowcase';
import { apiClient } from '@/lib/api';

const SPACE_SECTIONS: StorySection[] = [
  {
    num: '01',
    tag: 'KHÔNG GIAN ĐẲNG CẤP',
    titleWhite: 'KHÔNG GIAN STUDIO',
    titleOrange: 'ĐẲNG CẤP QUẬN 1',
    description:
      'Không gian kiến trúc tối giản hiện đại với tường bê tông trần, hệ đèn LED tuyến tính ánh cam ấm và hệ thống lọc khí chuẩn quốc tế. Mọi góc nhìn đều truyền cảm hứng tập luyện tập trung tuyệt đối.',
    highlights: [
      'Cổng Check-in QR không chạm chỉ 0.5 giây',
      'Hệ thống tủ đồ thông minh & phòng xông hơi cao cấp',
      'Ánh sáng kiến trúc tối ưu cho sức mạnh và sự tập trung',
    ],
    imageUrl: '/images/banners/01-space.jpg',
    imagePosition: 'left',
  },
  {
    num: '02',
    tag: 'THIẾT BỊ CHUẨN THI ĐẤU',
    titleWhite: 'KHU TẠ & MÁY TẬP',
    titleOrange: 'NHẬP KHẨU ĐỒNG BỘ',
    description:
      'Trang bị full dàn tạ Olympic, khung Power Rack chuẩn IPF và hệ máy tập khối cơ nhập khẩu nguyên chiếc. Không gian bố trí khoa học theo từng nhóm cơ, đảm bảo trải nghiệm mượt mà ngay cả giờ cao điểm.',
    highlights: [
      'Thanh đòn & bánh tạ Olympic cân chỉnh chính xác từng gram',
      'Khu Cardio tích hợp màn hình theo dõi nhịp tim thời gian thực',
      'Sàn cao su giảm chấn chuyên dụng dày 30mm',
    ],
    imageUrl: '/images/banners/02-equipment.jpg',
    imagePosition: 'right',
  },
  {
    num: '03',
    tag: 'HUẤN LUYỆN CÁ NHÂN HÓA',
    titleWhite: 'KHU VỰC PT 1:1',
    titleOrange: '& PHÒNG ĐO INBODY',
    description:
      'Khu vực tập riêng tư dành cho các buổi huấn luyện 1:1 cùng HLV đạt chứng chỉ quốc tế. Kết hợp máy phân tích thành phần cơ thể InBody đồng bộ trực tiếp lên Member Portal sau mỗi lần đo.',
    highlights: [
      'Lộ trình tập luyện & dinh dưỡng thiết kế riêng theo chỉ số cơ thể',
      'Lưu lịch sử InBody & biểu đồ tiến độ trực tiếp trên hệ thống',
      'Phục hồi chức năng & giãn cơ chuyên sâu sau buổi tập',
    ],
    imageUrl: '/images/banners/03-trainer.jpg',
    imagePosition: 'left',
  },
  {
    num: '04',
    tag: 'STUDIO LỚP NHÓM NĂNG LƯỢNG',
    titleWhite: 'STUDIO LỚP NHÓM',
    titleOrange: 'BỨT PHÁ MỖI NGÀY',
    description:
      'Hệ thống phòng Studio cách âm chuyên biệt cho Yoga Flow, HIIT Blast và Boxing Core. Đặt lịch trực tuyến 1 chạm, tự động quản lý danh sách chờ công bằng và minh bạch.',
    highlights: [
      'Hơn 40 khung giờ lớp nhóm mỗi tuần từ sáng sớm đến tối muộn',
      'Âm thanh & ánh sáng sân khấu tạo động lực tối đa',
      'Áp dụng ưu đãi Ví Voucher trực tiếp khi đăng ký gói hội viên',
    ],
    imageUrl: '/images/banners/04-community.jpg',
    imagePosition: 'right',
    ctaLabel: 'CHỌN GÓI HỘI VIÊN NGAY',
    ctaHref: '/memberships?section=plans&tab=gym',
  },
];

const DEFAULT_SPACE_BRANCH: BranchHighlight = {
  id: 'branch_q1',
  code: 'Q1-MAIN',
  name: 'FitCore Signature — Quận 1',
  address: '88 Nguyễn Huệ, Bến Nghé, Quận 1, TP.HCM',
  openTime: '05:30',
  closeTime: '22:30',
};

export default function SpacesShowcasePage() {
  const [branch, setBranch] = useState<BranchHighlight>(DEFAULT_SPACE_BRANCH);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<{ liveData: { branches: BranchHighlight[] } }>>('/home')
      .then((res) => {
        if (res.data.success && res.data.data.liveData.branches.length > 0) {
          setBranch(res.data.data.liveData.branches[0]);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <FullPageStoryShowcase
      headerLabel="KHÔNG GIAN STUDIO"
      footerBrand="FITCORE ARCHITECTURAL SHOWCASE"
      sections={SPACE_SECTIONS}
      firstSectionBranch={branch}
    />
  );
}
