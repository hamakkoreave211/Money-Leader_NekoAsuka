package jp.neko.moneyocr;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileInputStream;

/** Explicit handoff of a selected, verified PDF; never uploads or mutates the ledger. */
final class SavedPdfPrint {
    private SavedPdfPrint() {}
    interface Result { void finish(String mode, String failure); }

    static Intent shareIntent(Context context, File file) {
        Uri uri=FileProvider.getUriForFile(context,context.getPackageName()+".pdf",file);
        Intent share=new Intent(Intent.ACTION_SEND)
            .setType("application/pdf")
            .putExtra(Intent.EXTRA_STREAM,uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        share.setClipData(ClipData.newRawUri("Aurelia Ledger PDF",uri));
        return share;
    }

    static void choose(Activity activity,File file,int pages,Result result) {
        // Use separate buttons rather than launching an external app on file selection.
        final boolean[] handled={false};
        try {
            AlertDialog dialog=new AlertDialog.Builder(activity)
                .setTitle("PDFを印刷")
                .setMessage("印刷方法を選択してください。PDFには家計情報が含まれるため、共有先はご自身で確認してください。")
                .setPositiveButton("Androidの印刷",(d,w)->{
                    handled[0]=true;
                    try {
                        PrintManager manager=(PrintManager)activity.getSystemService(Context.PRINT_SERVICE);
                        if(manager==null||manager.print("Aurelia Ledger",new OriginalPdfAdapter(file,pages),
                            new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())==null)
                            throw new IllegalStateException("Print service unavailable");
                        result.finish("print",null);
                    } catch(RuntimeException e) {
                        file.delete();result.finish(null,"Androidの印刷画面を開けませんでした。");
                    }
                })
                .setNeutralButton("コンビニ印刷アプリへ共有",(d,w)->{
                    handled[0]=true;
                    try {
                        Intent share=shareIntent(activity,file);
                        Intent chooser=Intent.createChooser(share,"PDFの共有先を選択");
                        chooser.setClipData(share.getClipData());
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        activity.startActivity(chooser);
                        // External applications can read asynchronously; keep this private cache copy
                        // under the existing age-based cleanup policy.
                        result.finish("share",null);
                    } catch(RuntimeException e) {
                        file.delete();result.finish(null,"PDFの共有画面を開けませんでした。");
                    }
                })
                .setNegativeButton("キャンセル",null).create();
            dialog.setOnDismissListener(d->{
                if(!handled[0]){
                    handled[0]=true;file.delete();
                    result.finish(null,"PDFの印刷を中止しました。");
                }
            });
            dialog.show();
        } catch(RuntimeException e) {
            if(!handled[0]){
                handled[0]=true;file.delete();
                result.finish(null,"印刷方法の選択画面を開けませんでした。");
            }
        }
    }

    private static final class OriginalPdfAdapter extends PrintDocumentAdapter {
        private final File file;
        private final int pages;
        OriginalPdfAdapter(File file,int pages){this.file=file;this.pages=pages;}
        @Override public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes,
                CancellationSignal signal,LayoutResultCallback callback,Bundle extras) {
            if(signal.isCanceled()){callback.onLayoutCancelled();return;}
            callback.onLayoutFinished(new PrintDocumentInfo.Builder("Aurelia Ledger.pdf")
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(pages).build(),
                !newAttributes.equals(oldAttributes));
        }
        @Override public void onWrite(PageRange[] requested, ParcelFileDescriptor destination,
                CancellationSignal signal,WriteResultCallback callback) {
            // Report the range actually supplied: the spooler may extract the requested pages.
            // Copy original PDF bytes; do not re-render or change the saved document.
            new Thread(()->{
                boolean success=false;
                try (ParcelFileDescriptor.AutoCloseOutputStream out=new ParcelFileDescriptor.AutoCloseOutputStream(destination);
                     FileInputStream in=new FileInputStream(file)) {
                    PdfPrintCopy.copy(in,out,signal::isCanceled);
                    success=true;
                } catch(Exception e) {success=false;}
                if(signal.isCanceled())callback.onWriteCancelled();
                else if(success)callback.onWriteFinished(new PageRange[]{new PageRange(0,pages-1)});
                else callback.onWriteFailed("PDFを印刷用に読み込めませんでした。");
            },"ledger-pdf-print").start();
        }
        @Override public void onFinish(){file.delete();}
    }
}
