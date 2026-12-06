import * as aiTools from './aiTools';
import * as navigation from './navigation';
import * as pdfBasic from './pdfBasic';
import * as pdfCache from './pdfCache';
import * as pdfCreate from './pdfCreate';
import * as pdfEncrypt from './pdfEncrypt';
import * as pdfSign from './pdfSign';
import * as pdfViewer from './pdfViewer';
import * as utils from './utils';

/**
 * Registers tool handlers on `window` for declarative HTML triggers and initializes DOM listeners.
 */
export function registerAndInitTools(): void {
  navigation.initTheme();
  navigation.initNavigationListeners();
  pdfSign.initSignatureTools();
  pdfEncrypt.initEncryptTools();
  aiTools.initAiTools();

  const globals: Record<string, unknown> = {
    // Utilities
    showToast: utils.showToast,
    formatSize: utils.formatSize,
    copyText: utils.copyText,
    saveFile: utils.saveFile,
    buildPrintHTML: utils.buildPrintHTML,
    htmlFromText: utils.htmlFromText,
    openPrintWindow: utils.openPrintWindow,
    callGemini: utils.callGemini,
    extractPdfText: utils.extractPdfText,

    // Cache
    saveToPdfCache: pdfCache.saveToPdfCache,
    selectRecentFile: pdfCache.selectRecentFile,
    renderRecentFilesLists: pdfCache.renderRecentFilesLists,

    // Navigation & UI
    goPage: navigation.goPage,
    toggleNavMenu: navigation.toggleNavMenu,
    navGoPage: navigation.navGoPage,
    toggleLang: navigation.toggleLang,
    toggleTheme: navigation.toggleTheme,
    dragOver: navigation.dragOver,
    dragLeave: navigation.dragLeave,
    dropFiles: navigation.dropFiles,
    renderHistory: navigation.renderHistory,

    // Basic PDF tools
    addFiles: pdfBasic.addFiles,
    addFilesArr: pdfBasic.addFilesArr,
    renderMergeList: pdfBasic.renderMergeList,
    removeMergeFile: pdfBasic.removeMergeFile,
    mergePDFs: pdfBasic.mergePDFs,
    resetMerge: pdfBasic.resetMerge,
    loadSplit: pdfBasic.loadSplit,
    handleSplitFile: pdfBasic.handleSplitFile,
    splitPDF: pdfBasic.splitPDF,
    loadCompress: pdfBasic.loadCompress,
    compressPDF: pdfBasic.compressPDF,
    loadNumber: pdfBasic.loadNumber,
    numberPDF: pdfBasic.numberPDF,
    loadOrganize: pdfBasic.loadOrganize,
    renderOrgGrid: pdfBasic.renderOrgGrid,
    orgDragStart: pdfBasic.orgDragStart,
    orgDragOver: pdfBasic.orgDragOver,
    orgDrop: pdfBasic.orgDrop,
    deleteOrgPage: pdfBasic.deleteOrgPage,
    applyOrganize: pdfBasic.applyOrganize,

    // Viewer & Image to PDF
    loadPDFView: pdfViewer.loadPDFView,
    viewNextPage: pdfViewer.viewNextPage,
    viewPrevPage: pdfViewer.viewPrevPage,
    viewZoomIn: pdfViewer.viewZoomIn,
    viewZoomOut: pdfViewer.viewZoomOut,
    resetView: pdfViewer.resetView,
    handleImgToPdfFiles: pdfViewer.handleImgToPdfFiles,
    removeImg2PdfFile: pdfViewer.removeImg2PdfFile,
    resetImgToPdf: pdfViewer.resetImgToPdf,
    convertImagesToPdf: pdfViewer.convertImagesToPdf,

    // Signature
    clearSig: pdfSign.clearSig,
    saveSigToLibrary: pdfSign.saveSigToLibrary,
    selectSignature: pdfSign.selectSignature,
    downloadCurrentSig: pdfSign.downloadCurrentSig,
    loadSignPdf: pdfSign.loadSignPdf,
    signNextPage: pdfSign.signNextPage,
    signPrevPage: pdfSign.signPrevPage,
    embedAndDownload: pdfSign.embedAndDownload,

    // Encryption
    loadEncPdf: pdfEncrypt.loadEncPdf,
    encryptPDF: pdfEncrypt.encryptPDF,
    updateStrength: pdfEncrypt.updateStrength,
    encryptFile: pdfEncrypt.encryptFile,
    decryptFile: pdfEncrypt.decryptFile,

    // PDF Creation & Quick Templates
    createPDF: pdfCreate.createPDF,
    aiFormatAndCreate: pdfCreate.aiFormatAndCreate,
    useTemplate: pdfCreate.useTemplate,
    exportTemplate: pdfCreate.exportTemplate,

    // AI Tools
    handleSumFile: aiTools.handleSumFile,
    runSummarize: aiTools.runSummarize,
    exportSummaryPDF: aiTools.exportSummaryPDF,
    handleStudynoteFile: aiTools.handleStudynoteFile,
    runStudynote: aiTools.runStudynote,
    exportStudynotePDF: aiTools.exportStudynotePDF,
    handleOcrFile: aiTools.handleOcrFile,
    resetOcr: aiTools.resetOcr,
    handleChatFile: aiTools.handleChatFile,
    resetChat: aiTools.resetChat,
    sendChatMsg: aiTools.sendChatMsg,
    handleTrFile: aiTools.handleTrFile,
    runTranslate: aiTools.runTranslate,
    handleCmpFile: aiTools.handleCmpFile,
    runCompare: aiTools.runCompare,
    runAiCreate: aiTools.runAiCreate,
  };

  Object.assign(window, globals);
}
