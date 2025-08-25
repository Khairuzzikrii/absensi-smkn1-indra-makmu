import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { User, AttendanceRecord, Keterangan, AttendanceStatus, Coordinates, AttendanceType, AttendanceRemark } from '../types';
import { SCHOOL_COORDINATES, SCHOOL_RADIUS_KM, KETERANGAN_OPTIONS, SCHOOL_LOGO_PATH } from '../constants';
import { apiService } from '../services/apiService';
import { locationService } from '../services/locationService';
import { geminiService } from '../services/geminiService';
import GeminiMotivation from './GeminiMotivation';

// --- Notification Banner ---
const NotificationPermissionBanner = ({ onAllow, onDismiss, status }: {
    onAllow: () => void;
    onDismiss: () => void;
    status: NotificationPermission;
}) => {
    if (status !== 'default') return null;

    return (
        <div className="bg-blue-100 border-l-4 border-blue-500 text-blue-700 p-4 rounded-lg mb-6 flex justify-between items-center no-print">
            <div>
                <p className="font-bold">Dapatkan Pengingat Absensi</p>
                <p className="text-sm">Izinkan notifikasi untuk mendapatkan pengingat saat jam masuk dan pulang sekolah.</p>
            </div>
            <div className="flex gap-2">
                <button onClick={onAllow} className="bg-blue-500 hover:bg-blue-600 text-white font-bold py-1 px-3 rounded-md text-sm">Izinkan</button>
                <button onClick={onDismiss} className="text-slate-600 hover:text-slate-800 text-sm font-medium py-1 px-3">Nanti</button>
            </div>
        </div>
    );
};

// --- Teacher Dashboard ---
const TeacherDashboard: React.FC<{ currentUser: User; onLogout: () => void; }> = ({ currentUser, onLogout }) => {
  const [myAttendance, setMyAttendance] = useState<AttendanceRecord[]>([]);
  const [attendanceState, setAttendanceState] = useState<'idle' | 'form' | 'submitting' | 'submitted'>('idle');
  const [currentAttendanceType, setCurrentAttendanceType] = useState<AttendanceType | null>(null);
  
  // New location states
  const [locationStatus, setLocationStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [locationData, setLocationData] = useState<any>(null);
  const [locationError, setLocationError] = useState('');
  
  const [keterangan, setKeterangan] = useState<Keterangan>(Keterangan.HADIR);
  const [keteranganIzin, setKeteranganIzin] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  const [filterType, setFilterType] = useState<'month' | 'date'>('month');
  const [filterMonth, setFilterMonth] = useState(new Date().toISOString().slice(0, 7));
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');

  // Notification states
  const [notificationPermission, setNotificationPermission] = useState('default');
  const [showNotificationBanner, setShowNotificationBanner] = useState(false);
  const notificationTimeouts = useRef<{ checkIn?: number; checkOut?: number }>({});


  const fetchData = useCallback(() => {
    setMyAttendance(apiService.getAttendanceForUser(currentUser.id));
  }, [currentUser.id]);

  useEffect(() => {
    fetchData();
    if ('Notification' in window) {
      setNotificationPermission(Notification.permission);
      if (Notification.permission === 'default') {
          setShowNotificationBanner(true);
      }
    }
  }, [fetchData]);

  const today = new Date().toLocaleDateString('id-ID');

  const hasCheckedInToday = useMemo(() => {
    return myAttendance.some(rec => 
        new Date(rec.timestamp).toLocaleDateString('id-ID') === today && 
        rec.type === AttendanceType.CHECK_IN
    );
  }, [myAttendance, today]);

  const hasCheckedOutToday = useMemo(() => {
    return myAttendance.some(rec => 
        new Date(rec.timestamp).toLocaleDateString('id-ID') === today && 
        rec.type === AttendanceType.CHECK_OUT
    );
  }, [myAttendance, today]);

  // Effect for scheduling notifications
  useEffect(() => {
    const clearTimeouts = () => {
        if (notificationTimeouts.current.checkIn) clearTimeout(notificationTimeouts.current.checkIn);
        if (notificationTimeouts.current.checkOut) clearTimeout(notificationTimeouts.current.checkOut);
    };

    const scheduleNotification = (hour: number, minute: number, type: 'checkIn' | 'checkOut') => {
        const now = new Date();
        let notificationTime = new Date();
        notificationTime.setHours(hour, minute, 0, 0);
        
        if (notificationTime.getTime() < now.getTime()) {
            return;
        }

        const timeoutMs = notificationTime.getTime() - now.getTime();
        const notificationDetails = {
            checkIn: {
                title: 'Waktunya Absen Datang!',
                body: `Selamat pagi ${currentUser.name}! Jangan lupa untuk melakukan absensi datang.`
            },
            checkOut: {
                title: 'Waktunya Absen Pulang!',
                body: 'Waktu sekolah telah berakhir. Silakan lakukan absensi pulang. Terima kasih!'
            }
        };

        const timeoutId = window.setTimeout(() => {
            new Notification(notificationDetails[type].title, {
                body: notificationDetails[type].body,
                icon: SCHOOL_LOGO_PATH,
            });
        }, timeoutMs);

        notificationTimeouts.current[type] = timeoutId;
    };

    clearTimeouts(); 

    if (notificationPermission === 'granted') {
        if (!hasCheckedInToday) {
            scheduleNotification(7, 0, 'checkIn'); // 7:00 AM
        }
        
        if (hasCheckedInToday && !hasCheckedOutToday) {
            scheduleNotification(13, 30, 'checkOut'); // 1:30 PM
        }
    }
    
    return clearTimeouts;

  }, [notificationPermission, hasCheckedInToday, hasCheckedOutToday, currentUser.name]);


  const handleRequestNotificationPermission = async () => {
      if (!('Notification' in window)) {
          alert("Browser ini tidak mendukung notifikasi desktop.");
          return;
      }
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      setShowNotificationBanner(false);
  };
  
  const handleFetchLocation = async () => {
    setLocationStatus('loading');
    setLocationError('');
    try {
        const position = await locationService.getCurrentPosition();
        const employeeCoords: Coordinates = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        const dist = locationService.calculateDistance(employeeCoords, SCHOOL_COORDINATES);
        const isWithinRadius = dist <= SCHOOL_RADIUS_KM;
        const address = await geminiService.getAddressFromCoordinates(employeeCoords);

        setLocationData({
            employeeGps: employeeCoords, isGpsActive: true, distance: dist, isWithinRadius, address,
        });
        setLocationStatus('success');
    } catch (err: any) {
        const errorMsg = `Gagal mendapatkan lokasi: ${err.message}. Pastikan GPS aktif dan Anda telah memberikan izin lokasi.`;
        setLocationError(errorMsg);
        setLocationStatus('error');
        setLocationData(null);
    }
  };


  const handleStartAttendance = (type: AttendanceType) => {
    if (locationStatus !== 'success' || !locationData) {
        alert("Silakan ambil lokasi Anda terlebih dahulu sebelum melakukan absensi.");
        return;
    }
    setCurrentAttendanceType(type);
    setAttendanceState('form');
    setKeterangan(Keterangan.HADIR);
    setKeteranganIzin('');
    setError('');
    setSuccess('');
  };

  const handleSubmitAttendance = async () => {
    if ((keterangan === Keterangan.IZIN || keterangan === Keterangan.SAKIT) && !keteranganIzin.trim()) {
        setError('Mohon isi alasan Anda.');
        return;
    }
    
    setAttendanceState('submitting');
    setError('');
    setSuccess('');

    try {
        const now = new Date();
        const timestamp = now.getTime();
        const day = now.toLocaleDateString('id-ID', { weekday: 'long' });
        
        let remark: AttendanceRemark | null = null;
        const currentHour = now.getHours();
        if (keterangan === Keterangan.HADIR) {
            if (currentAttendanceType === AttendanceType.CHECK_IN) {
                remark = (currentHour < 8 || (currentHour === 8 && now.getMinutes() <= 30)) 
                    ? AttendanceRemark.ON_TIME : AttendanceRemark.LATE;
            } else if (currentAttendanceType === AttendanceType.CHECK_OUT) {
                 remark = (currentHour >= 13 && (currentHour < 14 || (currentHour === 14 && now.getMinutes() <= 30)))
                    ? AttendanceRemark.ON_TIME : AttendanceRemark.LATE;
            }
        }
        
        const newRecord: Omit<AttendanceRecord, 'id'> = {
            timestamp,
            userId: currentUser.id,
            userName: currentUser.name,
            jenisGtk: currentUser.jenisGtk,
            statusGtk: currentUser.statusGtk,
            day,
            schoolGps: SCHOOL_COORDINATES,
            employeeGps: locationData?.employeeGps || null,
            address: locationData?.address || null,
            isGpsActive: locationData?.isGpsActive ?? false,
            distance: locationData?.distance ?? null,
            isWithinRadius: keterangan === Keterangan.HADIR ? (locationData?.isWithinRadius ?? false) : true,
            status: keterangan === Keterangan.HADIR ? AttendanceStatus.HADIR : AttendanceStatus.TIDAK_HADIR,
            keterangan,
            keteranganIzin: (keterangan === Keterangan.IZIN || keterangan === Keterangan.SAKIT) ? keteranganIzin : undefined,
            notification: keterangan === Keterangan.HADIR && !(locationData?.isWithinRadius) ? 'Tidak Valid' : 'Valid',
            type: currentAttendanceType!,
            remark
        };

        apiService.addAttendanceRecord(newRecord);

        setSuccess(`Absen ${currentAttendanceType} berhasil dicatat!`);
        setAttendanceState('submitted');
        setTimeout(() => {
            setAttendanceState('idle');
            setLocationStatus('idle'); // Reset location status after successful attendance
            setLocationData(null);
            fetchData();
        }, 3000);

    } catch (err: any) {
        setError(`Terjadi kesalahan: ${err.message}`);
        setAttendanceState('form');
    }
  };
  
  const handleCancel = () => {
      setAttendanceState('idle');
  };
  
  const filteredAttendance = useMemo(() => {
    let records = [...myAttendance].sort((a,b) => b.timestamp - a.timestamp);
    if (filterType === 'month' && filterMonth) {
        return records.filter(rec => new Date(rec.timestamp).toISOString().slice(0, 7) === filterMonth);
    }
    if (filterType === 'date' && filterStartDate && filterEndDate) {
        const start = new Date(filterStartDate).getTime();
        const end = new Date(filterEndDate).setHours(23, 59, 59, 999);
        return records.filter(rec => rec.timestamp >= start && rec.timestamp <= end);
    }
    return records;
  }, [myAttendance, filterType, filterMonth, filterStartDate, filterEndDate]);

  const renderAttendanceForm = () => (
    <div className="fixed inset-0 bg-slate-900 bg-opacity-75 z-40 flex justify-center items-center p-4">
        <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md space-y-4">
            <h2 className="text-2xl font-bold text-slate-800 text-center">Absen {currentAttendanceType}</h2>
            {error && <div className="bg-red-100 border-l-4 border-red-500 text-red-700 p-4" role="alert"><p>{error}</p></div>}
            {success && <div className="bg-green-100 border-l-4 border-green-500 text-green-700 p-4" role="alert"><p>{success}</p></div>}

            {attendanceState === 'submitting' && <div className="text-center"><div className="w-10 h-10 border-4 border-dashed rounded-full animate-spin border-blue-500 mx-auto"></div><p className="mt-2">Mengirim data...</p></div>}
            {attendanceState === 'submitted' && <div className="text-center"><svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 mx-auto text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg><p className="mt-2 font-semibold">Berhasil!</p></div>}
            
            {attendanceState === 'form' && (
                <>
                    <div className="space-y-2 bg-slate-50 p-3 rounded-lg border">
                        <h3 className="font-semibold text-slate-700">Detail Lokasi (dari Peta)</h3>
                         <div className="text-sm space-y-1">
                            <p>Jarak: <span className="font-bold">{locationData.distance.toFixed(2)} km</span></p>
                            <p>Alamat: <span className="font-bold">{locationData.address}</span></p>
                            {locationData.isWithinRadius ? 
                                (<p className="text-green-600 font-bold">✅ Berada di dalam area sekolah.</p>) :
                                (<p className="text-red-600 font-bold">❌ Berada di luar area sekolah.</p>)
                            }
                        </div>
                    </div>

                    <div>
                        <label htmlFor="keterangan" className="block text-sm font-medium text-slate-700">Keterangan</label>
                        <select id="keterangan" value={keterangan} onChange={e => setKeterangan(e.target.value as Keterangan)} className="mt-1 block w-full border-slate-300 rounded-md shadow-sm">
                            {KETERANGAN_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                        </select>
                         {keterangan === Keterangan.HADIR && !locationData?.isWithinRadius &&
                            <p className="text-xs text-amber-600 mt-1">Anda berada di luar radius sekolah. Absensi 'Hadir' akan ditandai sebagai 'Tidak Valid'.</p>
                         }
                    </div>

                    {(keterangan === Keterangan.IZIN || keterangan === Keterangan.SAKIT) && (
                        <div>
                            <label htmlFor="keteranganIzin" className="block text-sm font-medium text-slate-700">Alasan</label>
                            <textarea id="keteranganIzin" value={keteranganIzin} onChange={e => setKeteranganIzin(e.target.value)} rows={3} className="mt-1 block w-full border-slate-300 rounded-md shadow-sm" placeholder={`Contoh: Ada keperluan keluarga mendesak`}></textarea>
                        </div>
                    )}
                    
                    <div className="flex justify-end gap-3 pt-2">
                        <button onClick={handleCancel} className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 px-4 rounded-lg">Batal</button>
                        <button onClick={handleSubmitAttendance} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">Kirim Absensi</button>
                    </div>
                </>
            )}
        </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
        {attendanceState !== 'idle' && renderAttendanceForm()}
        
        <header className="bg-white shadow-md p-4 flex justify-between items-center no-print sticky top-0 z-10">
            <div className="flex items-center space-x-4">
                <img src={SCHOOL_LOGO_PATH} alt="Logo" className="h-12 w-12"/>
                <div>
                    <h1 className="text-xl font-bold text-slate-800">Dashboard Guru</h1>
                    <p className="text-sm text-slate-500">Selamat datang, {currentUser.name}</p>
                </div>
            </div>
            <button onClick={onLogout} className="bg-red-500 hover:bg-red-600 text-white font-bold py-2 px-4 rounded-lg transition duration-300">
                Logout
            </button>
        </header>

        <main className="p-4 sm:p-6 lg:p-8 space-y-6">
            {showNotificationBanner && (
                <NotificationPermissionBanner
                    status={notificationPermission as NotificationPermission}
                    onAllow={handleRequestNotificationPermission}
                    onDismiss={() => setShowNotificationBanner(false)}
                />
            )}
            <GeminiMotivation userName={currentUser.name} />

            <div className="bg-white p-6 rounded-xl shadow-lg space-y-4">
                 <h2 className="text-2xl font-bold text-slate-800">Langkah 1: Validasi Lokasi Anda</h2>
                 {locationStatus === 'idle' && (
                    <div className="text-center p-4 bg-slate-50 rounded-lg">
                        <p className="text-slate-600 mb-4">Silakan ambil lokasi Anda untuk mengaktifkan tombol absensi.</p>
                        <button onClick={handleFetchLocation} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">Ambil Lokasi Saat Ini</button>
                    </div>
                 )}
                 {locationStatus === 'loading' && (
                    <div className="text-center p-4">
                         <div className="w-10 h-10 border-4 border-dashed rounded-full animate-spin border-blue-500 mx-auto"></div>
                         <p className="mt-3 text-slate-600">Mencari lokasi Anda...</p>
                    </div>
                 )}
                 {locationStatus === 'error' && (
                    <div className="text-center p-4 bg-red-50 rounded-lg">
                        <p className="text-red-700 font-semibold">Gagal Mendapatkan Lokasi</p>
                        <p className="text-red-600 text-sm mb-4">{locationError}</p>
                        <button onClick={handleFetchLocation} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">Coba Lagi</button>
                    </div>
                 )}
                 {locationStatus === 'success' && locationData && (
                    <div className="p-4 bg-green-50 rounded-lg border border-green-200 space-y-2">
                        <p className="text-lg font-bold text-green-800 text-center">✅ Lokasi Berhasil Didapatkan!</p>
                        <div className="text-sm space-y-1">
                            <p><strong>Jarak dari Sekolah:</strong> {locationData.distance.toFixed(2)} km</p>
                            <p><strong>Perkiraan Alamat:</strong> {locationData.address}</p>
                            <p className={`font-bold ${locationData.isWithinRadius ? 'text-green-600' : 'text-red-600'}`}>
                                {locationData.isWithinRadius ? 'Anda berada DI DALAM area sekolah.' : 'Anda berada DI LUAR area sekolah.'}
                            </p>
                        </div>
                        <button onClick={handleFetchLocation} className="text-sm text-blue-600 hover:text-blue-800 font-medium">Refresh Lokasi</button>
                    </div>
                 )}
            </div>

            <div className="bg-white p-6 rounded-xl shadow-lg">
                <h2 className="text-2xl font-bold text-slate-800 mb-4">Langkah 2: Lakukan Absensi Hari Ini</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <button onClick={() => handleStartAttendance(AttendanceType.CHECK_IN)} disabled={hasCheckedInToday || locationStatus !== 'success'} className="bg-green-500 hover:bg-green-600 text-white font-bold py-4 px-6 rounded-lg text-lg disabled:bg-slate-300 disabled:cursor-not-allowed">
                        {hasCheckedInToday ? '✅ Sudah Absen Datang' : 'Absen Datang'}
                    </button>
                    <button onClick={() => handleStartAttendance(AttendanceType.CHECK_OUT)} disabled={!hasCheckedInToday || hasCheckedOutToday || locationStatus !== 'success'} className="bg-orange-500 hover:bg-orange-600 text-white font-bold py-4 px-6 rounded-lg text-lg disabled:bg-slate-300 disabled:cursor-not-allowed">
                        {hasCheckedOutToday ? '✅ Sudah Absen Pulang' : 'Absen Pulang'}
                    </button>
                </div>
                 {locationStatus !== 'success' && <p className="text-xs text-slate-500 mt-2 text-center">Ambil lokasi pada Langkah 1 untuk mengaktifkan tombol ini.</p>}
            </div>

            <div className="bg-white p-6 rounded-xl shadow-lg">
                <h2 className="text-2xl font-bold text-slate-800 mb-4">Riwayat Absensi Saya</h2>
                 <div className="flex flex-wrap items-center gap-4 mb-4 bg-slate-50 p-3 rounded-lg border">
                    <select value={filterType} onChange={e => setFilterType(e.target.value as 'month' | 'date')} className="border-slate-300 rounded-md">
                        <option value="month">Per Bulan</option>
                        <option value="date">Per Tanggal</option>
                    </select>
                    {filterType === 'month' ? (
                        <input type="month" value={filterMonth} onChange={e => setFilterMonth(e.target.value)} className="border-slate-300 rounded-md"/>
                    ) : (
                        <div className="flex gap-2">
                             <input type="date" value={filterStartDate} onChange={e => setFilterStartDate(e.target.value)} className="border-slate-300 rounded-md"/>
                             <span>-</span>
                             <input type="date" value={filterEndDate} onChange={e => setFilterEndDate(e.target.value)} className="border-slate-300 rounded-md"/>
                        </div>
                    )}
                </div>
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-4 py-3 text-left text-xs font-medium uppercase">Tanggal & Waktu</th>
                                <th className="px-4 py-3 text-left text-xs font-medium uppercase">Tipe</th>
                                <th className="px-4 py-3 text-left text-xs font-medium uppercase">Status</th>
                                <th className="px-4 py-3 text-left text-xs font-medium uppercase">Keterangan</th>
                                <th className="px-4 py-3 text-left text-xs font-medium uppercase">Validasi</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                           {filteredAttendance.length > 0 ? filteredAttendance.map(rec => (
                               <tr key={rec.id}>
                                   <td className="px-4 py-2 whitespace-nowrap">{new Date(rec.timestamp).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                                   <td className="px-4 py-2">{rec.type}</td>
                                   <td className="px-4 py-2">
                                    <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${rec.remark === AttendanceRemark.LATE ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
                                       {rec.remark || '-'}
                                    </span>
                                   </td>
                                   <td className="px-4 py-2">{rec.keterangan}{rec.keteranganIzin ? ` (${rec.keteranganIzin})` : ''}</td>
                                   <td className="px-4 py-2">
                                       <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${rec.notification === 'Valid' ? 'bg-blue-100 text-blue-800' : 'bg-yellow-100 text-yellow-800'}`}>
                                           {rec.notification}
                                       </span>
                                   </td>
                               </tr>
                           )) : (
                               <tr><td colSpan={5} className="text-center py-10 text-slate-500">Tidak ada data absensi.</td></tr>
                           )}
                        </tbody>
                    </table>
                </div>
            </div>
        </main>
    </div>
  );
};

export default TeacherDashboard;