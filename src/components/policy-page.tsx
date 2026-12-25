import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

type PolicySection = { title: string; paragraphs: string[] };
const policyContent: Record<string, { title: string; intro: string; sections: PolicySection[] }> = {
  privacy: {
    title: "Chính sách bảo mật",
    intro: "Bản thông báo này mô tả cách bản triển khai LIVE TIKTOK GAME STUDIO hiện tại xử lý dữ liệu. Đây là thông tin sản phẩm, không phải ý kiến pháp lý. Chủ thể vận hành, địa chỉ liên hệ quyền riêng tư và thời hạn lưu production cần được điền, rà soát trước khi public.",
    sections: [
      { title: "Dữ liệu được xử lý", paragraphs: ["Khi đăng ký, hệ thống xử lý email, tên hiển thị, mã tài khoản, hash mật khẩu bằng scrypt, trạng thái xác minh email và metadata session (thời điểm, user-agent đã giới hạn). Mật khẩu dạng rõ không được lưu.", "Nếu người vận hành bật Google OAuth, Google cung cấp subject ID, email đã xác minh và tên hồ sơ cơ bản; OAuth không tự cấp quyền đọc TikTok LIVE hoặc quà tặng.", "Sự kiện LIVE chỉ được tiếp nhận khi người vận hành cấu hình provider tương thích và provider gửi webhook có chữ ký hợp lệ. Sự kiện/comment có thể chứa tên hiển thị và nội dung do provider gửi. Hiện không có provider TikTok LIVE được xác minh sẵn trong bản này." ] },
      { title: "Mục đích và bên xử lý", paragraphs: ["Dữ liệu tài khoản dùng để xác thực, phân quyền, lưu cấu hình game, event history, mapping, bảo mật và xử lý yêu cầu hỗ trợ/quyền dữ liệu.", "PostgreSQL là nơi lưu dữ liệu ứng dụng. Resend chỉ được gọi để gửi email giao dịch khi người vận hành cấu hình `RESEND_API_KEY` và `MAIL_FROM`. Nhà cung cấp hosting/backup cần được người triển khai kê khai theo thực tế.", "Bản hiện tại không tải Google Analytics, Meta Pixel hoặc script quảng cáo. Không được công bố chúng như đang sử dụng nếu chưa tích hợp." ] },
      { title: "Thời hạn, quyền và liên hệ", paragraphs: ["Session có thời hạn tối đa 30 ngày; người dùng có thể đăng xuất/thu hồi phiên. Lịch retention cho event, audit, backup và xóa bản sao backup production cần được người vận hành thiết lập.", "Người dùng đã đăng nhập có thể gửi yêu cầu truy cập, sửa, xóa, di chuyển hoặc phản đối trong Account Settings → Privacy requests. Yêu cầu được ghi nhận và cần Admin xử lý; gửi yêu cầu chưa đồng nghĩa dữ liệu đã bị xóa.", "Thông tin pháp nhân/địa chỉ/email liên hệ của đơn vị vận hành chưa được cung cấp. Không sử dụng hệ thống production để thu thập dữ liệu thật trước khi bổ sung thông tin và rà soát yêu cầu pháp luật tại khu vực phục vụ." ] },
    ],
  },
  terms: {
    title: "Điều khoản sử dụng",
    intro: "Điều khoản mẫu theo hành vi hiện có của sản phẩm. Người vận hành phải hoàn thiện thông tin chủ thể, luật áp dụng và rà soát chuyên môn trước khi đưa vào production.",
    sections: [
      { title: "Phạm vi dịch vụ", paragraphs: ["LIVE TIKTOK GAME STUDIO cung cấp tài khoản, dashboard và game Snake LIVE có thể chơi trong trình duyệt. Các game còn lại được đánh dấu kế hoạch, chưa khả dụng.", "Việc đăng nhập Google không đồng nghĩa có quyền truy cập TikTok LIVE. Tính năng nhận event thật phụ thuộc API/SDK/provider có hợp đồng và quyền hợp lệ; trạng thái phải được xác minh trước khi dùng." ] },
      { title: "Trách nhiệm người dùng", paragraphs: ["Bạn chịu trách nhiệm bảo vệ tài khoản, cấu hình mapping an toàn và có quyền hợp pháp đối với nội dung gửi lên. Không gửi dữ liệu nhạy cảm trong bình luận, tên quà hoặc ghi chú.", "Không sử dụng dịch vụ để vi phạm điều khoản nền tảng bên thứ ba, xâm phạm quyền sở hữu trí tuệ, gây hại hoặc né biện pháp bảo mật." ] },
      { title: "Tính sẵn sàng, sở hữu và thay đổi", paragraphs: ["Sản phẩm hiện không có thanh toán, gói thuê bao hoặc cam kết SLA. Tích hợp bên thứ ba có thể thay đổi hoặc ngừng hoạt động theo nhà cung cấp.", "Thông tin bản quyền, giới hạn trách nhiệm, giải quyết khiếu nại và luật điều chỉnh cần được người vận hành bổ sung theo mô hình pháp lý thực tế. Không dùng bản này thay tư vấn pháp luật." ] },
    ],
  },
  cookies: {
    title: "Chính sách cookie",
    intro: "Cookie Consent Manager cho phép từ chối hoặc tùy chỉnh cookie không thiết yếu. Bản hiện tại không khởi chạy analytics/marketing script.",
    sections: [
      { title: "Necessary", paragraphs: ["Cookie phiên `studio_session` là HttpOnly, SameSite=Lax và Secure trong production; dùng cho đăng nhập và bảo mật. Lựa chọn consent được lưu trong local storage và PostgreSQL khi API khả dụng." ] },
      { title: "Analytics, Marketing và Functional", paragraphs: ["Các nhóm này mặc định tắt. Người dùng có thể Accept, Reject hoặc Customize và thay đổi lại từ Account Settings/footer.", "Không có script analytics, pixel quảng cáo hay cookie tùy chọn nào được tải bởi ứng dụng. Nếu tích hợp sau này, người vận hành cần chặn trước consent hợp lệ khi luật yêu cầu, cập nhật danh sách nhà cung cấp và kiểm tra network/storage." ] },
      { title: "Phiên bản và pháp luật", paragraphs: ["Lựa chọn consent được lưu kèm phiên bản chính sách `2026-01`. Phân loại cookie và yêu cầu đồng ý khác nhau theo khu vực; người vận hành phải rà soát nơi cung cấp dịch vụ trước khi public." ] },
    ],
  },
  refunds: {
    title: "Chính sách hoàn tiền",
    intro: "Bản triển khai hiện tại không có bảng giá, xử lý thanh toán, gói subscription hoặc giao dịch thương mại điện tử.",
    sections: [
      { title: "Dịch vụ chưa thu phí", paragraphs: ["Không có khoản phí nào được thu qua ứng dụng này; vì vậy hiện không phát sinh quy trình hoàn tiền trong sản phẩm.", "Nếu dịch vụ trả phí được đưa vào hoạt động, người vận hành phải công bố giá, chủ thể bán, thông tin giao dịch, điều kiện hủy/hoàn tiền và quy trình khiếu nại trước khi nhận thanh toán." ] },
      { title: "Quyền người tiêu dùng", paragraphs: ["Chính sách này không hạn chế quyền bắt buộc của người tiêu dùng theo quy định áp dụng. Không tạo giao dịch hoặc quảng cáo giá cho đến khi thông tin thương mại và quy trình pháp lý được xác minh." ] },
    ],
  },
};

export function PolicyPage({ policy }: { policy: keyof typeof policyContent }) {
  const content = policyContent[policy];
  return <main className="policy-page"><header className="policy-nav"><Link href="/" className="public-brand"><span className="brand-symbol small-symbol"><i /><i /><i /></span> LIVE TIKTOK <b>GAME STUDIO</b></Link><Link className="button button-quiet" href="/"><ArrowLeft size={15} /> Trở về Studio</Link></header><article className="policy-document"><div className="policy-kicker"><ShieldCheck size={16} /> TÀI LIỆU CÔNG KHAI · PHIÊN BẢN 2026-01</div><h1>{content.title}</h1><p className="policy-intro">{content.intro}</p>{content.sections.map((section, index) => <section key={section.title} className="policy-section"><span className="policy-index">{String(index + 1).padStart(2, "0")}</span><div><h2>{section.title}</h2>{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div></section>)}<aside className="policy-disclaimer"><b>Trạng thái rà soát:</b> Chưa được Admin/chuyên gia pháp lý xác nhận. Vui lòng xem Legal Center và hoàn thiện thông tin vận hành trước khi triển khai công khai.</aside><footer className="policy-footer"><Link href="/privacy">Bảo mật</Link><Link href="/terms">Điều khoản</Link><Link href="/cookies">Cookie</Link><Link href="/refunds">Hoàn tiền</Link></footer></article></main>;
}
