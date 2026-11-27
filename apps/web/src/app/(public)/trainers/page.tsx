'use client';

import { useEffect, useState } from 'react';
import type { ApiResponse } from '@gympilot/shared';
import {
  FullPageStoryShowcase,
  type StorySection,
} from '@/components/public/FullPageStoryShowcase';
import { apiClient } from '@/lib/api';

interface LiveTrainer {
  id: string;
  name: string;
  specialty: string;
  branchCode: string;
}

const DEFAULT_TRAINER_HIGHLIGHTS = [
  '100% HLV sở hữu chứng chỉ quốc tế NASM / ACE / ISSA',
  'Chuyên sâu Strength, Hypertrophy, Boxing & Phục hồi chức năng',
  'Theo sát kỹ thuật từng hiệp tập và điều chỉnh tải trọng chuẩn xác',
];

function buildTrainerSections(liveTrainers: LiveTrainer[]): StorySection[] {
  const firstHighlights =
    liveTrainers.length > 0
      ? liveTrainers
          .slice(0, 3)
          .map((t) => `${t.name} — ${t.specialty} (${t.branchCode})`)
      : DEFAULT_TRAINER_HIGHLIGHTS;

  return [
    {
      num: '01',
      tag: 'CERTIFIED MASTER COACH',
      titleWhite: 'ĐỘI NGŨ HLV PT',
      titleOrange: 'CHỨNG CHỈ QUỐC TẾ',
      description:
        'Đội ngũ huấn luyện viên cá nhân tại FitCore được tuyển chọn khắt khe về chuyên môn giải phẫu học, cơ sinh học và kinh nghiệm dẫn dắt thực chiến giúp bạn rút ngắn tối đa thời gian đạt mục tiêu.',
      highlights: firstHighlights,
      imageUrl: '/images/banners/03-trainer.jpg',
      imagePosition: 'left',
    },
    {
      num: '02',
      tag: '1:1 PERSONALIZED PLAN',
      titleWhite: 'PHÁC ĐỒ TẬP 1:1',
      titleOrange: 'CÁ NHÂN HÓA 100%',
      description:
        'Mỗi hội viên có lộ trình tập luyện và định lượng dinh dưỡng thiết kế riêng theo thể trạng, lịch sinh hoạt và mục tiêu tăng cơ, giảm mỡ hoặc cải thiện sức bền.',
      highlights: [
        'Đánh giá tư thế, biên độ khớp & mất cân bằng cơ trước buổi đầu',
        'Giáo án linh hoạt theo tiến độ thực tế từng tuần',
        'Hỗ trợ thực đơn dinh dưỡng đơn giản, dễ áp dụng lâu dài',
      ],
      imageUrl: '/images/banners/02-equipment.jpg',
      imagePosition: 'right',
    },
    {
      num: '03',
      tag: 'INBODY & PROGRESS SYNC',
      titleWhite: 'ĐO LƯỜNG INBODY',
      titleOrange: 'ĐỒNG BỘ THEO TUẦN',
      description:
        'Mọi chỉ số cân nặng, phần trăm mỡ cơ thể và khối lượng cơ xương được HLV cập nhật trực tiếp sau mỗi kỳ đo InBody, vẽ biểu đồ trực quan ngay trên Member Portal.',
      highlights: [
        'Theo dõi biến thiên cơ — mỡ minh bạch theo từng mốc thời gian',
        'Cảnh báo sớm giai đoạn chững cân để điều chỉnh giáo án kịp thời',
        'Lưu trữ trọn đời lịch sử tập luyện và điểm danh trên hệ thống',
      ],
      imageUrl: '/images/banners/01-space.jpg',
      imagePosition: 'left',
    },
    {
      num: '04',
      tag: 'BOOK PT SESSION',
      titleWhite: 'ĐẶT LỊCH TẬP PT',
      titleOrange: 'CHỦ ĐỘNG 1 CHẠM',
      description:
        'Chọn HLV yêu thích, chọn khung giờ trống và xác nhận lịch tập 1:1 trực tuyến. Hệ thống tự động gửi thông báo 2 chiều khi HLV duyệt lịch hoặc hoàn thành buổi tập.',
      highlights: [
        'Đặt lịch, đổi giờ hoặc hủy lịch minh bạch trên Member Portal',
        'Nhận thông báo tức thì khi HLV xác nhận ca tập PT',
        'Xem điểm đánh giá thật từ cộng đồng hội viên trước khi chọn HLV',
      ],
      imageUrl: '/images/banners/04-community.jpg',
      imagePosition: 'right',
      ctaLabel: 'CHỌN GÓI HỘI VIÊN NGAY',
      ctaHref: '/memberships',
    },
  ];
}

export default function TrainersShowcasePage() {
  const [liveTrainers, setLiveTrainers] = useState<LiveTrainer[]>([]);

  useEffect(() => {
    void apiClient
      .get<ApiResponse<{ liveData: { trainers: LiveTrainer[] } }>>('/home')
      .then((res) => {
        if (res.data.success && res.data.data.liveData.trainers.length > 0) {
          setLiveTrainers(res.data.data.liveData.trainers);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <FullPageStoryShowcase
      headerLabel="HLV CHUYÊN NGHIỆP"
      footerBrand="FITCORE COACHING SHOWCASE"
      sections={buildTrainerSections(liveTrainers)}
    />
  );
}
