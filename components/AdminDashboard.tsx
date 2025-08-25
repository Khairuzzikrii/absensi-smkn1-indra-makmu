import React, { useState, useEffect, useMemo } from 'react';
import { User, AttendanceRecord, UserRole, JenisGTK, StatusGTK, Keterangan, AttendanceType, AttendanceRemark } from '../types';
import { apiService } from '../services/apiService';
import { exportService } from '../services/exportService';
import { SCHOOL_LOGO_PATH, JENIS_GTK_OPTIONS, STATUS_GTK_OPTIONS } from '../constants';
import GeminiMotivation from './GeminiMotivation';

interface AdminDashboardProps {
  currentUser: User;
  onLogout: () => void;
}

const AdminDashboard: React.FC<AdminDashboardProps> = ({ currentUser, onLogout }) => {
  const [activeTab, setActiveTab] = useState<'monthly' | 'daily' | 'employee' | 'userManagement'>('monthly');
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const fetchData = () => {
    setAttendanceRecords(apiService.getAttendanceRecords());
    setUsers(apiService.getUsers().filter(u => u.role === UserRole.TEACHER));
  };

  useEffect(() => {
    fetchData();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white shadow-md p-4 flex justify-between items-center no-print sticky top-0 z-20">
        <div className="flex items-center space-x-4">
          <img src={SCHOOL_LOGO_PATH} alt="Logo" className="h-12 w-12"/>
          <div>
            <h1 className="text-xl font-bold text-slate-800">Dashboard Admin</h1>
            <p className="text-sm text-slate-500">Selamat datang, {currentUser.name}</p>
          </div>
        </div>
        <button onClick={onLogout} className="bg-red-500 hover:bg-red-600 text-white font-bold py-2 px-4 rounded-lg transition duration-300">
          Logout
        </button>
      </header>

      <main className="p-4 sm:p-6 lg:p-8 space-y-6">
        <GeminiMotivation userName={currentUser.name} />

        <div className="bg-white p-6 rounded-xl shadow-lg space-y-4">
            <h2 className="text-2xl font-bold text-slate-800">Laporan & Manajemen</h2>
             <div className="border-b border-slate-200">
                <nav className="-mb-px flex space-x-6 overflow-x-auto" aria-label="Tabs">
                    <button onClick={() => setActiveTab('monthly')} className={`${activeTab === 'monthly' ? 'border-blue-500 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'} whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm`}>📅 Rekap Bulanan</button>
                    <button onClick={() => setActiveTab('daily')} className={`${activeTab === 'daily' ? 'border-blue-500 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'} whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm`}>📊 Filter Tanggal</button>
                    <button onClick={() => setActiveTab('employee')} className={`${activeTab === 'employee' ? 'border-blue-500 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'} whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm`}>👤 Rekap Per Pegawai</button>
                    <button onClick={() => setActiveTab('userManagement')} className={`${activeTab === 'userManagement' ? 'border-blue-500 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'} whitespace-nowrap py-3 px-1 border-b-2 font-medium text-sm`}>🛠️ Manajemen Pegawai</button>
                </nav>
            </div>
            
             <div className="pt-4">
                {activeTab === 'monthly' && <ReportsSection users={users} attendanceRecords={attendanceRecords} tab={activeTab} />}
                {activeTab === 'daily' && <ReportsSection users={users} attendanceRecords={attendanceRecords} tab={activeTab} />}
                {activeTab === 'employee' && <ReportsSection users={users} attendanceRecords={attendanceRecords} tab={activeTab} />}
                {activeTab === 'userManagement' && <UserManagementSection users={users} refreshData={fetchData} />}
            </div>
        </div>
      </main>
    </div>
  );
};


const ReportsSection: React.FC<{ users: User[], attendanceRecords: AttendanceRecord[], tab: 'monthly' | 'daily' | 'employee' }> = ({ users, attendanceRecords, tab }) => {
    const [monthlyFilter, setMonthlyFilter] = useState(new Date().toISOString().slice(0, 7));
    const [dailyStartFilter, setDailyStartFilter] = useState(new Date().toISOString().slice(0, 10));
    const [dailyEndFilter, setDailyEndFilter] = useState(new Date().toISOString().slice(0, 10));
    const [employeeFilter, setEmployeeFilter] = useState('');
    const [employeeMonthFilter, setEmployeeMonthFilter] = useState('');

    const monthlyReportData = useMemo(() => {
        if (!monthlyFilter) return [];
        const filteredRecords = attendanceRecords.filter(r => new Date(r.timestamp).toISOString().slice(0, 7) === monthlyFilter && r.type === AttendanceType.CHECK_IN);
        const userStats: { [userId: string]: { name: string; hadir: number; izin: number; sakit: number; terlambat: number; total: number } } = {};

        for (const user of users) {
            userStats[user.id] = { name: user.name, hadir: 0, izin: 0, sakit: 0, terlambat: 0, total: 0 };
        }

        filteredRecords.forEach(rec => {
            if (userStats[rec.userId]) {
                if (rec.keterangan === Keterangan.HADIR) userStats[rec.userId].hadir++;
                if (rec.keterangan === Keterangan.IZIN) userStats[rec.userId].izin++;
                if (rec.keterangan === Keterangan.SAKIT) userStats[rec.userId].sakit++;
                if (rec.remark === AttendanceRemark.LATE) userStats[rec.userId].terlambat++;
            }
        });
        
        const totalDaysInMonth = new Date(parseInt(monthlyFilter.slice(0,4)), parseInt(monthlyFilter.slice(5,7)), 0).getDate();
        
        return Object.values(userStats).map(stat => {
            return { ...stat, persentase: totalDaysInMonth > 0 ? ((stat.hadir / totalDaysInMonth) * 100).toFixed(1) + '%' : '0.0%' }
        }).sort((a,b) => a.name.localeCompare(b.name));
    }, [monthlyFilter, attendanceRecords, users]);

    const dailyReportData = useMemo(() => {
        if (!dailyStartFilter || !dailyEndFilter) return [];
        const start = new Date(dailyStartFilter).getTime();
        const end = new Date(dailyEndFilter).setHours(23, 59, 59, 999);
        return attendanceRecords.filter(r => r.timestamp >= start && r.timestamp <= end).sort((a,b) => b.timestamp - a.timestamp);
    }, [dailyStartFilter, dailyEndFilter, attendanceRecords]);
    
    const employeeReportData = useMemo(() => {
        if (!employeeFilter) return { summary: null, records: [] };
        let records = attendanceRecords.filter(r => r.userId === employeeFilter);
        if (employeeMonthFilter) {
            records = records.filter(r => new Date(r.timestamp).toISOString().slice(0, 7) === employeeMonthFilter);
        }
        
        const checkInRecords = records.filter(r => r.type === AttendanceType.CHECK_IN);
        const summary = checkInRecords.reduce((acc, rec) => {
            if (rec.keterangan === Keterangan.HADIR) acc.hadir++;
            if (rec.keterangan === Keterangan.IZIN) acc.izin++;
            if (rec.keterangan === Keterangan.SAKIT) acc.sakit++;
            if (rec.remark === AttendanceRemark.LATE) acc.terlambat++;
            acc.total++;
            return acc;
        }, { hadir: 0, izin: 0, sakit: 0, total: 0, terlambat: 0 });
        
        return { summary, records: records.sort((a,b) => b.timestamp - a.timestamp) };
    }, [employeeFilter, employeeMonthFilter, attendanceRecords]);
    
    const getMonthName = (monthStr: string) => new Date(monthStr + '-02').toLocaleString('id-ID', { month: 'long', year: 'numeric' });

    const dailyReportColumns = [
        {header: 'Waktu', dataKey: 'timestamp' as keyof AttendanceRecord}, 
        {header: 'Nama', dataKey: 'userName'  as keyof AttendanceRecord},
        {header: 'Tipe', dataKey: 'type' as keyof AttendanceRecord},
        {header: 'Status Waktu', dataKey: 'remark' as keyof AttendanceRecord},
        {header: 'Alamat', dataKey: 'address' as keyof AttendanceRecord},
        {header: 'Keterangan', dataKey: 'keteranganIzin' as keyof AttendanceRecord},
    ];

    if (tab === 'monthly') return (
        <div>
            <div className="flex flex-wrap items-end gap-4 mb-4 bg-slate-50 p-3 rounded-lg border">
                <div><label className="text-sm font-medium text-slate-600">Pilih Bulan</label><input type="month" value={monthlyFilter} onChange={e => setMonthlyFilter(e.target.value)} className="mt-1 w-full border-slate-300 rounded-md"/></div>
                <button onClick={() => exportService.exportToCSV(monthlyReportData, `rekap_bulanan_${monthlyFilter}`, ["name", "hadir", "izin", "sakit", "terlambat", "persentase"])} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg text-sm">Export CSV</button>
                <button onClick={() => exportService.exportReportToPDF(monthlyReportData, `Rekap Bulanan`, [{header: 'Nama', dataKey: 'name'}, {header: 'Hadir', dataKey: 'hadir'}, {header: 'Izin', dataKey: 'izin'}, {header: 'Sakit', dataKey: 'sakit'}, {header: 'Terlambat', dataKey: 'terlambat'}, {header: '% Hadir', dataKey: 'persentase'}], { subtitle: `Periode: ${getMonthName(monthlyFilter)}` })} className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg text-sm">Export PDF</button>
            </div>
            <div className="overflow-x-auto"><table className="min-w-full divide-y divide-slate-200"><thead className="bg-slate-50"><tr>{["Nama", "Hadir", "Izin", "Sakit", "Terlambat", "% Hadir"].map(h=><th key={h} className="px-4 py-3 text-left text-xs font-medium uppercase">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-200">{monthlyReportData.map(d=><tr key={d.name}><td className="px-4 py-2 font-medium">{d.name}</td><td className="px-4 py-2">{d.hadir}</td><td className="px-4 py-2">{d.izin}</td><td className="px-4 py-2">{d.sakit}</td><td className="px-4 py-2 text-red-600 font-semibold">{d.terlambat}</td><td className="px-4 py-2 font-semibold">{d.persentase}</td></tr>)}</tbody></table></div>
        </div>
    );
    if (tab === 'daily') return (
        <div>
            <div className="flex flex-wrap items-end gap-4 mb-4 bg-slate-50 p-3 rounded-lg border">
                <div className="flex-grow grid grid-cols-1 sm:grid-cols-2 gap-4"><label className="text-sm font-medium text-slate-600 col-span-full">Pilih Rentang Tanggal</label>
                <div><label className="text-xs">Dari Tanggal</label><input type="date" value={dailyStartFilter} onChange={e => setDailyStartFilter(e.target.value)} className="w-full border-slate-300 rounded-md"/></div>
                <div><label className="text-xs">Sampai Tanggal</label><input type="date" value={dailyEndFilter} onChange={e => setDailyEndFilter(e.target.value)} className="w-full border-slate-300 rounded-md"/></div></div>
                <button onClick={() => exportService.exportToCSV(dailyReportData, `laporan_harian_${dailyStartFilter}_${dailyEndFilter}`)} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg text-sm">Export CSV</button>
                <button onClick={() => exportService.exportReportToPDF(dailyReportData, `Laporan Harian`, dailyReportColumns, { subtitle: `Periode: ${dailyStartFilter} s/d ${dailyEndFilter}` })} className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg text-sm">Export PDF</button>
            </div>
            <div className="overflow-x-auto"><table className="min-w-full divide-y divide-slate-200"><thead className="bg-slate-50"><tr>{dailyReportColumns.map(c=><th key={c.header} className="px-4 py-3 text-left text-xs font-medium uppercase">{c.header}</th>)}</tr></thead><tbody className="divide-y divide-slate-200">{dailyReportData.map(d=><tr key={d.id}><td className="px-4 py-2">{new Date(d.timestamp).toLocaleString('id-ID')}</td><td className="px-4 py-2">{d.userName}</td><td className="px-4 py-2">{d.type}</td><td className="px-4 py-2">{d.remark}</td><td className="px-4 py-2">{d.address}</td><td className="px-4 py-2">{d.keterangan}{d.keteranganIzin ? ` (${d.keteranganIzin})` : ''}</td></tr>)}</tbody></table></div>
        </div>
    );
    if (tab === 'employee') return (
        <div>
            <div className="flex flex-wrap items-end gap-4 mb-4 bg-slate-50 p-3 rounded-lg border">
                <div><label className="text-sm font-medium text-slate-600">Pilih Pegawai</label><select value={employeeFilter} onChange={e=>setEmployeeFilter(e.target.value)} className="mt-1 w-full border-slate-300 rounded-md"><option value="">-- Pilih Pegawai --</option>{users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
                <div><label className="text-sm font-medium text-slate-600">Bulan (Opsional)</label><input type="month" value={employeeMonthFilter} onChange={e=>setEmployeeMonthFilter(e.target.value)} className="mt-1 w-full border-slate-300 rounded-md"/></div>
                <button onClick={() => exportService.exportToCSV(employeeReportData.records, `rekap_pegawai_${employeeFilter}`)} disabled={!employeeFilter} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-lg text-sm disabled:bg-slate-300">Export CSV</button>
                <button onClick={() => exportService.exportReportToPDF(employeeReportData.records, `Rekap Pegawai`, dailyReportColumns, { subtitle: `Pegawai: ${users.find(u=>u.id===employeeFilter)?.name}` })} disabled={!employeeFilter} className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-lg text-sm disabled:bg-slate-300">Export PDF</button>
            </div>
            {employeeFilter && employeeReportData.summary && <div className="grid grid-cols-2 md:grid-cols-5 gap-4 my-4 text-center">
                <div className="bg-green-100 p-3 rounded-lg"><div className="text-2xl font-bold text-green-800">{employeeReportData.summary.hadir}</div><div className="text-sm">Hadir</div></div>
                <div className="bg-yellow-100 p-3 rounded-lg"><div className="text-2xl font-bold text-yellow-800">{employeeReportData.summary.izin}</div><div className="text-sm">Izin</div></div>
                <div className="bg-orange-100 p-3 rounded-lg"><div className="text-2xl font-bold text-orange-800">{employeeReportData.summary.sakit}</div><div className="text-sm">Sakit</div></div>
                <div className="bg-red-100 p-3 rounded-lg"><div className="text-2xl font-bold text-red-800">{employeeReportData.summary.terlambat}</div><div className="text-sm">Terlambat</div></div>
                <div className="bg-slate-100 p-3 rounded-lg"><div className="text-2xl font-bold text-slate-800">{employeeReportData.summary.total}</div><div className="text-sm">Total Hari</div></div>
            </div>}
            <div className="overflow-x-auto"><table className="min-w-full divide-y divide-slate-200"><thead className="bg-slate-50"><tr>{dailyReportColumns.map(c=><th key={c.header} className="px-4 py-3 text-left text-xs font-medium uppercase">{c.header}</th>)}</tr></thead><tbody className="divide-y divide-slate-200">{!employeeFilter ? (<tr><td colSpan={dailyReportColumns.length} className="text-center py-10 text-slate-500">Silakan pilih pegawai untuk melihat rekap.</td></tr>) : employeeReportData.records.length > 0 ? employeeReportData.records.map(d=><tr key={d.id}><td className="px-4 py-2">{new Date(d.timestamp).toLocaleString('id-ID')}</td><td className="px-4 py-2">{d.userName}</td><td className="px-4 py-2">{d.type}</td><td className="px-4 py-2">{d.remark}</td><td className="px-4 py-2">{d.address}</td><td className="px-4 py-2">{d.keterangan}{d.keteranganIzin ? ` (${d.keteranganIzin})` : ''}</td></tr>) : (<tr><td colSpan={dailyReportColumns.length} className="text-center py-10 text-slate-500">Tidak ada data untuk pegawai ini.</td></tr>)}</tbody></table></div>
        </div>
    );
    return null;
};

const EditUserModal: React.FC<{user: User; isOpen: boolean; onClose: () => void; onSave: () => void;}> = ({ user, isOpen, onClose, onSave }) => {
    const [formData, setFormData] = useState({ name: '', jenisGtk: user.jenisGtk, statusGtk: user.statusGtk, password: ''});

    useEffect(() => {
        if(user) {
            setFormData({ name: user.name, jenisGtk: user.jenisGtk, statusGtk: user.statusGtk, password: '' });
        }
    }, [user]);

    if (!isOpen || !user) return null;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
    };

    const handleSave = () => {
        const updatedUser = { ...user, name: formData.name, jenisGtk: formData.jenisGtk, statusGtk: formData.statusGtk };
        if (formData.password) {
            if (formData.password.length < 6) {
                alert("Password baru minimal harus 6 karakter.");
                return;
            }
            updatedUser.password = formData.password;
        }
        apiService.updateUser(updatedUser);
        onSave();
    };

    return (
         <div className="fixed inset-0 bg-black bg-opacity-60 z-50 flex justify-center items-center p-4">
            <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md space-y-4">
                <h2 className="text-2xl font-bold text-slate-800">Edit Pegawai</h2>
                <div>
                    <label htmlFor="name" className="block text-sm font-medium text-slate-700">Nama Lengkap</label>
                    <input type="text" name="name" id="name" value={formData.name} onChange={handleChange} className="mt-1 block w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm"/>
                </div>
                <div>
                    <label htmlFor="jenisGtk" className="block text-sm font-medium text-slate-700">Jenis GTK</label>
                    <select name="jenisGtk" id="jenisGtk" value={formData.jenisGtk} onChange={handleChange} className="mt-1 block w-full px-3 py-2 border border-slate-300 bg-white rounded-md shadow-sm">
                        {JENIS_GTK_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                </div>
                 <div>
                    <label htmlFor="statusGtk" className="block text-sm font-medium text-slate-700">Status GTK</label>
                    <select name="statusGtk" id="statusGtk" value={formData.statusGtk} onChange={handleChange} className="mt-1 block w-full px-3 py-2 border border-slate-300 bg-white rounded-md shadow-sm">
                        {STATUS_GTK_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                </div>
                <div>
                    <label htmlFor="password"className="block text-sm font-medium text-slate-700">Password Baru (Opsional)</label>
                    <input type="password" name="password" id="password" value={formData.password} onChange={handleChange} className="mt-1 block w-full px-3 py-2 border border-slate-300 rounded-md shadow-sm" placeholder="Isi untuk mengganti password"/>
                    <p className="text-xs text-slate-500 mt-1">Kosongkan jika tidak ingin mengubah password.</p>
                </div>
                <div className="flex justify-end gap-3 pt-4">
                    <button onClick={onClose} className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 px-4 rounded-lg">Batal</button>
                    <button onClick={handleSave} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded-lg">Simpan Perubahan</button>
                </div>
            </div>
        </div>
    );
};

const UserManagementSection: React.FC<{users: User[], refreshData: () => void}> = ({ users, refreshData }) => {
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [selectedUser, setSelectedUser] = useState<User | null>(null);

    const handleEdit = (user: User) => {
        setSelectedUser(user);
        setIsEditModalOpen(true);
    };

    const handleDelete = (user: User) => {
        if (window.confirm(`Apakah Anda yakin ingin menghapus ${user.name}? Tindakan ini akan menghapus semua data absensi milik pengguna ini dan tidak dapat diurungkan.`)) {
            apiService.deleteUser(user.id);
            refreshData();
        }
    };
    
    const handleSave = () => {
        setIsEditModalOpen(false);
        setSelectedUser(null);
        refreshData();
    }

    return (
        <div className="space-y-4">
            {selectedUser && <EditUserModal user={selectedUser} isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} onSave={handleSave} />}
            <p className="text-sm text-slate-600">Total Pegawai Terdaftar: {users.length}</p>
            <div className="overflow-x-auto border rounded-lg">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Nama</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Jenis GTK</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Status GTK</th>
                            <th className="px-4 py-3 text-left text-xs font-medium uppercase">Aksi</th>
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                        {users.map(user => (
                            <tr key={user.id}>
                                <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-900">{user.name}</td>
                                <td className="px-4 py-3 whitespace-nowrap text-slate-600">{user.jenisGtk}</td>
                                <td className="px-4 py-3 whitespace-nowrap text-slate-600">{user.statusGtk}</td>
                                <td className="px-4 py-3 whitespace-nowrap text-sm font-medium space-x-2">
                                    <button onClick={() => handleEdit(user)} className="text-blue-600 hover:text-blue-900">Edit</button>
                                    <button onClick={() => handleDelete(user)} className="text-red-600 hover:text-red-900">Hapus</button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default AdminDashboard;