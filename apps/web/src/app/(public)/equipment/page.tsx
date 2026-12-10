'use client';

import {
  FullPageStoryShowcase,
  type StorySection,
} from '@/components/public/FullPageStoryShowcase';

const EQUIPMENT_SECTIONS: StorySection[] = [
  {
    num: '01',
    tag: 'OLYMPIC FREE WEIGHT',
    titleWhite: 'DÀN TẠ OLYMPIC',
    titleOrange: 'CHUẨN THI ĐẤU IPF',
    description:
      'Toàn bộ thanh đòn Olympic, tạ tay thép phay CNC và bánh tạ calibrated đều đạt chuẩn thi đấu chuyên nghiệp. Bề mặt nhám knurling tối ưu độ bám tay mà không gây đau rát khi tập nặng.',
    highlights: [
      'Tạ đơn từ 2kg đến 60kg phủ Urethane siêu bền chống ồn',
      'Thanh đòn Power Bar & Weightlifting Bar chuẩn IPF',
      'Ghế tập đa góc chịu tải trên 500kg bọc da kháng khuẩn',
    ],
    imageUrl: '/images/banners/02-equipment.jpg',
    imagePosition: 'left',
  },
  {
    num: '02',
    tag: 'PLATE-LOADED & RACKS',
    titleWhite: 'KHUNG POWER RACK',
    titleOrange: '& MÁY CƠ SINH HỌC',
    description:
      'Dàn máy tập nhập khẩu thiết kế theo đường chuyển động cơ sinh học tự nhiên, cô lập nhóm cơ chính xác tuyệt đối và giảm tối đa áp lực lên khớp vai, gối và cột sống.',
    highlights: [
      '6 khung Half-Rack & Full-Rack độc lập không phải chờ đợi',
      'Hệ máy cáp đôi đa năng tỉ số truyền mượt mà không giật cục',
      'Sàn nâng tạ gỗ sồi kết hợp cao su giảm chấn 30mm',
    ],
    imageUrl: '/images/banners/01-space.jpg',
    imagePosition: 'right',
  },
  {
    num: '03',
    tag: 'SMART CARDIO & INBODY',
    titleWhite: 'CARDIO THÔNG MINH',
    titleOrange: '& ĐO INBODY 770',
    description:
      'Máy chạy bộ không động cơ AirRunner, máy chèo thuyền Concept2 và hệ thống phân tích cơ thể InBody độ chính xác cao giúp đo lường từng chỉ số mỡ, cơ xương và đồng bộ ngay về tài khoản hội viên.',
    highlights: [
      'Theo dõi nhịp tim & lượng calo đốt cháy theo thời gian thực',
      'Đo InBody miễn phí định kỳ và lưu biểu đồ trên Member Portal',
      'Khu vực giãn cơ & súng massage phục hồi chuyên sâu',
    ],
    imageUrl: '/images/banners/03-trainer.jpg',
    imagePosition: 'left',
  },
  {
    num: '04',
    tag: 'MEMBERSHIP ACCESS',
    titleWhite: 'TRẢI NGHIỆM TRỌN BỘ',
    titleOrange: 'THIẾT BỊ ĐỈNH CAO',
    description:
      'Chỉ với 1 gói hội viên linh hoạt theo tháng, quý hoặc theo buổi, bạn toàn quyền sử dụng toàn bộ hệ thống thiết bị cao cấp tại FitCore kèm ưu đãi trực tiếp từ Ví Voucher.',
    highlights: [
      'Không giới hạn thời gian sử dụng máy trong khung giờ mở cửa',
      'Hướng dẫn kỹ thuật sử dụng máy miễn phí cho hội viên mới',
      'Áp dụng ngay mã giảm giá FITCORE20 / GYMNEW150K khi thanh toán',
    ],
    imageUrl: '/images/banners/04-community.jpg',
    imagePosition: 'right',
    ctaLabel: 'XEM BẢNG GIÁ GÓI TẬP',
    ctaHref: '/memberships?section=plans&tab=gym',
  },
];

export default function EquipmentShowcasePage() {
  return (
    <FullPageStoryShowcase
      headerLabel="THIẾT BỊ CAO CẤP"
      footerBrand="FITCORE EQUIPMENT SHOWCASE"
      sections={EQUIPMENT_SECTIONS}
    />
  );
}
