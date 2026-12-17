package jp.neko.moneyocr;

import android.content.Context;
import com.google.android.gms.common.moduleinstall.ModuleInstall;
import com.google.android.gms.common.moduleinstall.ModuleInstallClient;
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest;
import com.google.android.gms.common.moduleinstall.ModuleInstallStatusUpdate;
import com.google.android.gms.common.moduleinstall.InstallStatusListener;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.text.TextRecognizer;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/** Optional Japanese model acquisition. No image or statement is sent for download. Worker only. */
final class OcrModel {
    interface Status { void show(String message); }
    static void ensure(Context context, TextRecognizer recognizer, Status status) throws Exception {
        ModuleInstallClient client=ModuleInstall.getClient(context.getApplicationContext());
        if(Tasks.await(client.areModulesAvailable(recognizer),20,TimeUnit.SECONDS).areModulesAvailable()) return;
        status.show("初回の日本語OCRモデルを取得しています。Wi-Fi等に接続してください。");
        CountDownLatch done=new CountDownLatch(1);
        AtomicBoolean completed=new AtomicBoolean();
        InstallStatusListener listener=update->{
            int state=update.getInstallState();
            if(state==ModuleInstallStatusUpdate.InstallState.STATE_COMPLETED){
                completed.set(true);done.countDown();
            }else if(state==ModuleInstallStatusUpdate.InstallState.STATE_FAILED ||
                     state==ModuleInstallStatusUpdate.InstallState.STATE_CANCELED){done.countDown();}
        };
        try {
            com.google.android.gms.common.moduleinstall.ModuleInstallResponse response=Tasks.await(
                client.installModules(ModuleInstallRequest.newBuilder().addApi(recognizer).setListener(listener).build()),
                30,TimeUnit.SECONDS);
            if(!response.areModulesAlreadyInstalled()) {
                done.await(120,TimeUnit.SECONDS);
                if(!completed.get() && !Tasks.await(client.areModulesAvailable(recognizer),20,TimeUnit.SECONDS).areModulesAvailable())
                    throw new IllegalStateException("日本語OCRモデルの取得が完了していません。");
            }
            if(!Tasks.await(client.areModulesAvailable(recognizer),20,TimeUnit.SECONDS).areModulesAvailable())
                throw new IllegalStateException("日本語OCRモデルを利用できません。");
        } finally {client.unregisterListener(listener);}
    }
}
