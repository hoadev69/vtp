import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../shared/api/client.js';
import LabelSvg from './LabelSvg.jsx';
import ResultLabel from './ResultLabel.jsx';

const labelWidthPx = 105 / 25.4 * 96;

function extractShortToken(search) {
    const params = new URLSearchParams(search);
    if (params.get('barcode')) return '';
    for (const [key, value] of params.entries()) {
        if (value === '' && /^[a-z0-9]{6,24}$/i.test(key)) return key;
    }
    return '';
}

function readLabelFromParams(params) {
    return {
        district: params.get('chonHuyen') || '',
        commune: params.get('chonXa') || '',
        village: params.get('chonThon') || '',
        barcode: params.get('barcode') || '',
        recipientName: params.get('nhapTen') || '',
        phone: params.get('nhapSdt') || '',
        itemCount: params.get('soHang') || '',
        itemName: params.get('tenHang') || '',
        createdAt: params.get('createdAt') || '',
    };
}

export default function OrderResultPage() {
    const search = window.location.search;
    const params = new URLSearchParams(search);
    const shortToken = extractShortToken(search);
    const useSvgPreview = params.get('__renderer') !== 'legacy';

    const [labelData, setLabelData] = useState(() => (shortToken ? null : readLabelFromParams(params)));
    const [isLoading, setIsLoading] = useState(Boolean(shortToken));
    const [loadError, setLoadError] = useState('');
    const previewRef = useRef(null);
    const [previewScale, setPreviewScale] = useState(1);
    const [barcodeError, setBarcodeError] = useState(false);
    const [qrError, setQrError] = useState(false);

    useEffect(() => {
        if (!shortToken) {
            setLabelData(readLabelFromParams(new URLSearchParams(window.location.search)));
            setIsLoading(false);
            setLoadError('');
            return undefined;
        }

        let current = true;
        setIsLoading(true);
        setLoadError('');
        setBarcodeError(false);
        setQrError(false);

        apiRequest(`/api/ketqua/${encodeURIComponent(shortToken)}`)
            .then(data => {
                if (!current) return;
                const fields = data?.fields || {};
                setLabelData({
                    district: data?.district || '',
                    commune: data?.commune || '',
                    village: data?.village || '',
                    barcode: data?.barcode || '',
                    recipientName: fields.nhapTen || '',
                    phone: fields.nhapSdt || '',
                    itemCount: fields.soHang || '',
                    itemName: fields.tenHang || '',
                    createdAt: data?.created_at || '',
                });
            })
            .catch(error => {
                if (!current) return;
                setLabelData(null);
                setLoadError(error?.message || 'Không tìm thấy thông tin tem hoặc mã đã hết hạn.');
            })
            .finally(() => {
                if (current) setIsLoading(false);
            });

        return () => { current = false; };
    }, [shortToken, search]);

    useEffect(() => {
        const element = previewRef.current;
        if (!element) return undefined;

        const observer = new ResizeObserver(entries => {
            const availableWidth = entries[0]?.contentRect.width || labelWidthPx;
            setPreviewScale(Math.min(1, availableWidth / labelWidthPx));
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [labelData?.barcode]);

    const barcode = labelData?.barcode || '';
    const district = labelData?.district || '';
    const districtShort = district.split('.')[1] || '';
    const hasRequiredBarcode = Boolean(barcode);
    const hasCodeError = barcodeError || qrError;

    return (
        <section className="result-page" aria-labelledby="result-page-title">
            <header className="result-page__heading">
                <div>
                    <p className="result-page__eyebrow">VTP · KẾT QUẢ</p>
                    <h1 id="result-page-title">Tem vận chuyển</h1>
                </div>
                {!isLoading && hasRequiredBarcode && (
                    <button
                        className="result-page__print"
                        type="button"
                        onClick={() => window.print()}
                        disabled={hasCodeError}
                    >
                        In tem A7
                    </button>
                )}
            </header>

            {isLoading ? (
                <p className="order-state" role="status">Đang tải thông tin tem...</p>
            ) : loadError ? (
                <p className="result-page__error" role="alert">{loadError}</p>
            ) : !hasRequiredBarcode ? (
                <p className="result-page__error" role="alert">
                    Không tìm thấy mã vạch. Vui lòng quay lại và nhập mã vạch.
                </p>
            ) : (
                <>
                    {hasCodeError && (
                        <p className="result-page__error" role="alert">
                            Không thể tải đầy đủ QR hoặc mã vạch. Kiểm tra kết nối rồi thử lại trước khi in.
                        </p>
                    )}
                    <div
                        className="result-page__preview"
                        ref={previewRef}
                        style={{ '--label-preview-scale': previewScale }}
                    >
                        {useSvgPreview ? <LabelSvg
                            district={district}
                            districtShort={districtShort}
                            commune={labelData.commune}
                            village={labelData.village}
                            recipientName={labelData.recipientName}
                            phone={labelData.phone}
                            itemCount={labelData.itemCount}
                            itemName={labelData.itemName}
                            barcode={barcode}
                            createdAt={labelData.createdAt}
                            barcodeError={barcodeError}
                            qrError={qrError}
                            onBarcodeError={() => setBarcodeError(true)}
                            onQrError={() => setQrError(true)}
                        /> : <ResultLabel
                            district={district}
                            districtShort={districtShort}
                            commune={labelData.commune}
                            village={labelData.village}
                            recipientName={labelData.recipientName}
                            phone={labelData.phone}
                            itemCount={labelData.itemCount}
                            itemName={labelData.itemName}
                            barcode={barcode}
                            barcodeError={barcodeError}
                            qrError={qrError}
                            onBarcodeError={() => setBarcodeError(true)}
                            onQrError={() => setQrError(true)}
                        />}
                    </div>
                </>
            )}
        </section>
    );
}
