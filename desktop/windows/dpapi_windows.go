//go:build windows

package main

import (
	"errors"
	"syscall"
	"unsafe"
)

var (
	crypt32              = syscall.NewLazyDLL("crypt32.dll")
	kernel32             = syscall.NewLazyDLL("kernel32.dll")
	procCryptProtectData = crypt32.NewProc("CryptProtectData")
	procCryptUnprotect   = crypt32.NewProc("CryptUnprotectData")
	procLocalFree        = kernel32.NewProc("LocalFree")
)

type dataBlob struct {
	cbData uint32
	pbData *byte
}

func toBlob(data []byte) *dataBlob {
	if len(data) == 0 {
		return &dataBlob{}
	}
	return &dataBlob{cbData: uint32(len(data)), pbData: &data[0]}
}

func fromBlob(blob *dataBlob) []byte {
	if blob.cbData == 0 || blob.pbData == nil {
		return nil
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(blob.pbData)))
	out := make([]byte, blob.cbData)
	copy(out, unsafe.Slice(blob.pbData, blob.cbData))
	return out
}

func dpapiProtect(plain []byte) ([]byte, error) {
	var out dataBlob
	const cryptprotectUiForbidden = 0x1
	r1, _, err := procCryptProtectData.Call(
		uintptr(unsafe.Pointer(toBlob(plain))),
		0, 0, 0, 0,
		cryptprotectUiForbidden,
		uintptr(unsafe.Pointer(&out)),
	)
	if r1 == 0 {
		return nil, err
	}
	return fromBlob(&out), nil
}

func dpapiUnprotect(cipher []byte) ([]byte, error) {
	var out dataBlob
	const cryptprotectUiForbidden = 0x1
	r1, _, err := procCryptUnprotect.Call(
		uintptr(unsafe.Pointer(toBlob(cipher))),
		0, 0, 0, 0,
		cryptprotectUiForbidden,
		uintptr(unsafe.Pointer(&out)),
	)
	if r1 == 0 {
		if err != nil {
			return nil, err
		}
		return nil, errors.New("dpapi unprotect failed")
	}
	return fromBlob(&out), nil
}
