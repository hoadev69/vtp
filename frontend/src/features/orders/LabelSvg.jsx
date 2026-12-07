import React from 'react';
import a7Template from './assets/A7_8006_v2.svg';
import logoVtp from './assets/logo-vtp.png';
import iconBo from './assets/icon-bo.svg';

let measureContext;

function textWidth(text, fontSize, fontWeight) {
    if (typeof document === 'undefined') return text.length * fontSize * 0.55;
    if (!measureContext) measureContext = document.createElement('canvas').getContext('2d');
    measureContext.font = `${fontWeight} ${fontSize}px Arial, Roboto, sans-serif`;
    return measureContext.measureText(text).width;
}

function fitLine(value, maxWidth, fontSize, fontWeight, minScale = 0.78) {
    const text = String(value ?? '');
    const width = textWidth(text, fontSize, fontWeight);
    if (width <= maxWidth || !width) return { text, fontSize };

    const scaledSize = fontSize * maxWidth / width;
    if (scaledSize >= fontSize * minScale) return { text, fontSize: scaledSize };

    const finalSize = fontSize * minScale;
    const characters = Array.from(text.normalize('NFC'));
    let low = 0;
    let high = characters.length;
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (textWidth(`${characters.slice(0, middle).join('')}…`, finalSize, fontWeight) <= maxWidth) low = middle;
        else high = middle - 1;
    }
    return { text: `${characters.slice(0, low).join('')}…`, fontSize: finalSize };
}

function wrapLines(value, maxWidth, fontSize, fontWeight, maxLines = 2) {
    const words = String(value ?? '').trim().split(/\s+/u).filter(Boolean);
    if (!words.length) return [''];

    const lines = [];
    let line = '';
    for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && textWidth(candidate, fontSize, fontWeight) > maxWidth) {
            lines.push(line);
            line = word;
        } else {
            line = candidate;
        }
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines) return lines;

    const result = lines.slice(0, maxLines);
    const previous = result[maxLines - 1];
    const remaining = lines.slice(maxLines - 1).join(' ');
    result[maxLines - 1] = fitLine(`${previous} ${remaining}`, maxWidth, fontSize, fontWeight).text;
    return result;
}

function formatSlipDate(value) {
    const date = value ? new Date(value) : new Date();
    const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
    const pad = num => String(num).padStart(2, '0');
    const d = `${pad(safeDate.getDate())}-${pad(safeDate.getMonth() + 1)}-${safeDate.getFullYear()}`;
    const t = `${pad(safeDate.getHours())}:${pad(safeDate.getMinutes())}`;
    const fullT = `${t}:${pad(safeDate.getSeconds())}`;
    return { short: `${d} ${t}`, slash: `${pad(safeDate.getDate())}/${pad(safeDate.getMonth() + 1)}/${safeDate.getFullYear()} ${fullT}` };
}

function LabelText({
    x,
    y,
    value,
    fontSize = 9,
    fontWeight = 500,
    maxWidth,
    uppercase = false,
    textAnchor = 'start',
    fill = '#000',
}) {
    const text = uppercase ? String(value ?? '').toLocaleUpperCase('vi-VN') : String(value ?? '');
    const fitted = maxWidth ? fitLine(text, maxWidth, fontSize, fontWeight) : { text, fontSize };
    return (
        <text
            x={x}
            y={y}
            fill={fill}
            fontFamily="Arial, Roboto, sans-serif"
            fontSize={fitted.fontSize}
            fontWeight={fontWeight}
            textAnchor={textAnchor}
        >
            {fitted.text}
            {fitted.text !== text && <title>{text}</title>}
        </text>
    );
}

export default function LabelSvg({
    district,
    districtShort,
    commune,
    village,
    recipientName,
    phone,
    itemCount,
    itemName,
    barcode,
    createdAt,
    barcodeError,
    qrError,
    onBarcodeError,
    onQrError,
}) {
    const encodedBarcode = encodeURIComponent(barcode);
    const address = [village, commune ? `X.${commune}` : '', district, 'T.Lào Cai'].filter(Boolean).join(', ');
    const addressLines = wrapLines(address, 224, 8, 500, 2);
    const routeLabel = ['TTKT1', districtShort || district, commune].filter(Boolean).join(' - ');
    const postOfficeLabel = commune ? `BC ${commune} - LCI` : 'TTKT1 - LCI';
    const productSummary = [itemCount ? `(${itemCount})` : '', itemName].filter(Boolean).join(' ') || '—';
    const dates = formatSlipDate(createdAt);
    const barcodeLabelWidth = Math.min(260, textWidth(barcode, 11, 700));
    const barcodeTextX = 189 + 8;

    return (
        <svg
            aria-label={`Tem vận chuyển ${barcode}`}
            className="result-label-svg"
            height="74mm"
            role="img"
            viewBox="0 0 378 272"
            width="105mm"
            xmlns="http://www.w3.org/2000/svg"
        >
            <title>Tem vận chuyển {barcode}</title>
            <rect x="0" y="0" width="378" height="272" fill="#fff" />
            <image href={a7Template} x="0" y="0" width="378" height="272" preserveAspectRatio="none" />
            <rect x="0.5" y="0.5" width="377" height="271" fill="none" stroke="#000" strokeWidth="1" />

            {/* Index badge (top-right) */}
            <rect x="366" y="1" width="11" height="11" rx="5.5" fill="#fff" stroke="#000" strokeWidth="0.9" />
            <text x="371.5" y="9" fill="#000" fontFamily="Arial, Roboto, sans-serif" fontSize="8" fontWeight="700" textAnchor="middle">1</text>

            {/* Logo VTP */}
            <image href={logoVtp} x="334" y="8" width="40" height="13" preserveAspectRatio="xMidYMid meet" />

            {/* Geography header */}
            <LabelText x={45} y={15} value="Lào Cai" fontSize={10} fontWeight={700} uppercase maxWidth={260} />
            <LabelText x={45} y={32} value={districtShort || district} fontSize={12} fontWeight={700} uppercase maxWidth={165} />
            <LabelText x={45} y={49} value={commune} fontSize={10} fontWeight={700} uppercase maxWidth={195} />
            <LabelText x={376} y={32} value={postOfficeLabel} fontSize={10} fontWeight={700} uppercase textAnchor="end" maxWidth={145} />

            {/* Route box */}
            <rect x="2" y="54" width="374" height="21" fill="none" stroke="#000" strokeWidth="1" />
            <LabelText x={189} y={69} value={`${routeLabel} /`} fontSize={13} fontWeight={700} uppercase textAnchor="middle" maxWidth={366} />

            {/* Block 1: weight & service */}
            <LabelText
                x={376}
                y={87}
                value="0.05 / 0.05 Kg / - - - (cm) / NHANH / NỘI MIỀN / TTKT1"
                fontSize={8.5}
                fontWeight={700}
                textAnchor="end"
                maxWidth={372}
            />

            {/* Block 2: sender / timestamp | waybill */}
            <LabelText
                x={2}
                y={100}
                value={`${recipientName || 'VTP'} | ${dates.slash}`}
                fontSize={7.5}
                fontWeight={500}
                uppercase
                maxWidth={255}
            />
            <LabelText x={376} y={100} value={barcode} fontSize={8} fontWeight={700} uppercase textAnchor="end" maxWidth={112} />

            {/* Center Code 128 Barcode + Icon + Waybill text */}
            {barcodeError ? (
                <text x="189" y="130" fill="#a32626" fontFamily="Arial, sans-serif" fontSize="9.5" textAnchor="middle">Không tải được mã vạch</text>
            ) : (
                <image
                    aria-label="Mã vạch"
                    href={`/api/barcode?text=${encodedBarcode}`}
                    x="119"
                    y="104"
                    width="140"
                    height="40"
                    preserveAspectRatio="none"
                    onError={onBarcodeError}
                />
            )}
            <image href={iconBo} x={Math.max(60, 189 - barcodeLabelWidth / 2 - 10)} y="145" width="15" height="12" preserveAspectRatio="xMidYMid meet" />
            <LabelText x={barcodeTextX} y={155} value={barcode} fontSize={11} fontWeight={700} textAnchor="middle" maxWidth={260} />

            {/* Receiver & Address */}
            <LabelText x={2} y={171} value={`${recipientName} / ${phone || '**********'}`} fontSize={8.5} fontWeight={500} maxWidth={224} />
            <text x="2" y="183" fill="#000" fontFamily="Arial, Roboto, sans-serif" fontSize="8" fontWeight="500">
                {addressLines.map((line, index) => (
                    <tspan key={`${index}-${line}`} x="2" dy={index === 0 ? 0 : 10}>{line}</tspan>
                ))}
            </text>

            {/* Right QR Code */}
            {qrError ? (
                <text x="340" y="192" fill="#a32626" fontFamily="Arial, sans-serif" fontSize="8" textAnchor="middle">Lỗi QR</text>
            ) : (
                <image
                    aria-label="Mã QR"
                    href={`/api/qrcode?text=${encodedBarcode}`}
                    x="312"
                    y="162"
                    width="56"
                    height="56"
                    preserveAspectRatio="none"
                    onError={onQrError}
                />
            )}

            {/* COD & KHÔNG XEM HÀNG */}
            <LabelText x={58} y={213} value="********* đ" fontSize={11} fontWeight={700} maxWidth={140} />
            <rect x="230" y="201" width="72" height="14" fill="none" stroke="#E30D05" strokeWidth="1.2" strokeDasharray="3 2" />
            <LabelText x={266} y={210.5} value="KHÔNG XEM HÀNG" fontSize={6.8} fontWeight={700} textAnchor="middle" fill="#E30D05" />

            {/* Product & Order Note & Date */}
            <LabelText x={2} y={232} value={productSummary} fontSize={9} fontWeight={500} maxWidth={274} />
            <LabelText x={2} y={245} value={`Ghi chú: ${itemCount ? `${itemCount} kiện` : '—'}`} fontSize={8} fontWeight={500} maxWidth={274} />
            <LabelText x={340} y={236} value={dates.short} fontSize={8} fontWeight={700} textAnchor="middle" maxWidth={68} />
        </svg>
    );
}
